import { IncidentId, type RuntimeFailure } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8Words, C8WordsOf } from "../../src/c8-failures.js"
import type { CamundaFailure } from "../../src/port/camunda-failure.js"
import { C8Commands } from "../../src/writing/c8-commands.js"
import { C8WriteError } from "../../src/writing/c8-write-error.js"
import {
  failed,
  problem,
  type RestRoute,
  TOPOLOGY,
  WritingCamundaRest,
} from "../support/fake-transport.js"
import { incident } from "../support/rows.js"

const OPEN = { route: "GET /incidents/7", answer: incident("7") }
const JOB = "PATCH /jobs/400"
const RESOLUTION = "POST /incidents/7/resolution"
const GRANT =
  "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."
const RETRY_AGAIN = "Retry the incident again, or resolve it in Operate."
const SET_TO_ONE =
  "Pulse set the retries of the job of incident 7 to 1, but the cluster did not confirm the incident resolved:"
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

type Answer = ReturnType<typeof failed>

const MISSING: [string, Answer, RuntimeFailure, boolean] = [
  "a 404 that names the missing resource",
  problem(404, "NOT_FOUND", "None."),
  "rejected",
  false,
]
const ANSWERED: readonly [string, Answer, RuntimeFailure, boolean][] = [
  ["a 409, the wrong state", problem(409, "INVALID_STATE", "Wrong state."), "rejected", false],
  ["a 400, an argument it refuses", problem(400, "INVALID_ARGUMENT", "No."), "rejected", false],
  ["a 403 of the cluster", problem(403, "FORBIDDEN", "Unauthorized."), "forbidden", false],
  ["a 503, its backpressure", problem(503, "RESOURCE_EXHAUSTED", "Busy."), "engineFailure", false],
  [
    "a 504, listeners past the time",
    problem(504, "DEADLINE_EXCEEDED", "Late."),
    "engineFailure",
    true,
  ],
]
const ANSWERS = [MISSING, ...ANSWERED]

function shownWords(kind: RuntimeFailure, mayHaveApplied: boolean): string {
  return mayHaveApplied ? `[the cluster's ${kind}]. ${MAY_HAVE_APPLIED}` : `[the cluster's ${kind}]`
}

function failingAt(route: string, answer: Answer, words?: C8Words) {
  const later = route === JOB ? [] : [{ route: JOB, answer: undefined }]
  const routes: RestRoute[] = [TOPOLOGY, OPEN, ...later, { route, answer }]
  const camunda = new WritingCamundaRest(routes)
  const asked: RuntimeFailure[] = []
  const wordsOf: C8WordsOf = (_error, kind) => {
    asked.push(kind)
    return words ?? { message: `[the cluster's ${kind}]` }
  }
  const commands = C8Commands.over(camunda, { wordsOf, operationReference: () => 5 })
  return { camunda, asked, retry: () => commands.retryIncident(IncidentId("7")) }
}

async function writeError(retry: Promise<void>): Promise<C8WriteError> {
  const error: unknown = await retry.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof C8WriteError)) {
    throw new Error(`the retry did not fail with a C8WriteError: ${String(error)}`)
  }
  return error
}

describe("a retry whose job update fails", () => {
  test.each(ANSWERS)(
    "with $0: $2, may have applied $3, and never resolves the incident",
    async (_about, answer, kind, mayHaveApplied) => {
      const { camunda, retry } = failingAt(JOB, answer)

      const error = await writeError(retry())

      expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
        kind,
        mayHaveApplied,
        shownWords(kind, mayHaveApplied),
      ])
      expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7", JOB])
    },
  )

  test("refused for a missing grant, names UPDATE_PROCESS_INSTANCE", async () => {
    const { retry } = failingAt(JOB, problem(403, "FORBIDDEN", "Unauthorized."))

    expect((await writeError(retry())).hint).toBe(GRANT)
  })

  test("refused by a connection that only reads, is unsupported and sent nothing", async () => {
    const refused: CamundaFailure = { kind: "transport", reason: "refused-write", code: undefined }
    const { camunda, retry } = failingAt(JOB, failed(refused))

    const error = await writeError(retry())

    expect([error.failure, error.mayHaveApplied]).toEqual(["unsupported", false])
    expect(camunda.sentRoutes()).not.toContain(RESOLUTION)
  })
})

describe("a retry whose resolution fails after the job update", () => {
  test.each(ANSWERED)(
    "with $0: $2, and may have applied, since the job's retries changed",
    async (_about, answer, kind, resolutionMayHaveApplied) => {
      const { camunda, asked, retry } = failingAt(RESOLUTION, answer)

      const error = await writeError(retry())

      expect([error.failure, error.mayHaveApplied]).toEqual([kind, true])
      expect(error.message).toBe(`${SET_TO_ONE} ${shownWords(kind, resolutionMayHaveApplied)}`)
      expect(asked).toEqual([kind])
      expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7", JOB, RESOLUTION])
    },
  )

  test("with a 404 that names the incident, says it was resolved already, not to retry again", async () => {
    const { camunda, retry } = failingAt(RESOLUTION, MISSING[1])

    const error = await writeError(retry())

    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      true,
      "Incident 7 was resolved already, though the cluster's search still showed it open. Pulse set the retries of its job to 1 and resolved nothing.",
      "The cluster's search shows a change a few seconds late, so refresh to see the incident's state.",
    ])
    expect(error.cause).toMatchObject({ failure: "rejected", mayHaveApplied: false })
    expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7", JOB, RESOLUTION])
  })

  test("with a 404 of another root, keeps the cluster's words: no incident is named gone", async () => {
    const error = await writeError(failingAt(RESOLUTION, problem(404, "Not Found", "No.")).retry())

    expect([error.failure, error.message]).toEqual([
      "misconfigured",
      `${SET_TO_ONE} [the cluster's misconfigured]`,
    ])
  })

  test("says to retry again where the surface gives no hint, and keeps a hint it gives", async () => {
    const conflict = problem(409, "INVALID_STATE", "Wrong state.")
    const plain = await writeError(failingAt(RESOLUTION, conflict).retry())
    const hinted = await writeError(
      failingAt(RESOLUTION, conflict, { message: "conflict", hint: "the surface's hint" }).retry(),
    )

    expect([plain.hint, hinted.hint]).toEqual([RETRY_AGAIN, "the surface's hint"])
  })

  test("refused for a missing grant, names UPDATE_PROCESS_INSTANCE, and keeps the cause", async () => {
    const error = await writeError(
      failingAt(RESOLUTION, problem(403, "FORBIDDEN", "Unauthorized.")).retry(),
    )

    expect(error.hint).toBe(GRANT)
    expect(error.cause).toMatchObject({ name: "RuntimeError", failure: "forbidden" })
    expect(error.cause).toHaveProperty("mayHaveApplied", false)
  })
})
