import { IncidentId, RuntimeError, type IncidentRetries } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8WordsOf } from "../../src/c8-failures.js"
import { C8Commands } from "../../src/writing/c8-commands.js"
import { C8WriteError } from "../../src/writing/c8-write-error.js"
import {
  FakeCamundaRest,
  problem,
  type RestRoute,
  TOPOLOGY,
  WritingCamundaRest,
} from "../support/fake-transport.js"
import { incident } from "../support/rows.js"

const IN_ITS_OWN_WORDS: C8WordsOf = (_error, kind) => ({ message: `the surface's ${kind}` })
const LARGEST_SAFE = 9007199254740991
const RETRIED = [
  "GET /topology",
  "GET /incidents/7",
  "PATCH /jobs/400",
  "POST /incidents/7/resolution",
]
const OPEN = { route: "GET /incidents/7", answer: incident("7") }
const JOB = { route: "PATCH /jobs/400", answer: undefined }
const RESOLUTION = { route: "POST /incidents/7/resolution", answer: undefined }
const ELSEWHERE = "Fix its cause, then resolve it in Operate."

function commandsOver(routes: readonly RestRoute[], references = [LARGEST_SAFE]) {
  const camunda = new WritingCamundaRest(routes)
  const minted = [...references]
  const commands: IncidentRetries = C8Commands.over(camunda, {
    wordsOf: IN_ITS_OWN_WORDS,
    operationReference: () => minted.shift() ?? 0,
  })
  return { camunda, commands }
}

async function refusal(retry: Promise<void>): Promise<RuntimeError> {
  const error: unknown = await retry.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!RuntimeError.is(error)) {
    throw new Error(`the retry did not fail with a RuntimeError: ${String(error)}`)
  }
  return error
}

async function writeRefusal(retry: Promise<void>): Promise<C8WriteError> {
  const error = await refusal(retry)
  if (!(error instanceof C8WriteError)) {
    throw new Error(`the retry did not fail with a C8WriteError: ${error.message}`)
  }
  return error
}

describe("a retry of a cluster's incident", () => {
  test("reads it open, sets its job's retries to 1, then resolves it, one reference in both bodies", async () => {
    const { camunda, commands } = commandsOver([TOPOLOGY, OPEN, JOB, RESOLUTION])

    await expect(commands.retryIncident(IncidentId("7"))).resolves.toBeUndefined()

    expect(camunda.sentRoutes()).toEqual(RETRIED)
    expect(camunda.requests.slice(2).map(({ body }) => body)).toEqual([
      `{"changeset":{"retries":1},"operationReference":${String(LARGEST_SAFE)}}`,
      `{"operationReference":${String(LARGEST_SAFE)}}`,
    ])
  })

  test("mints a reference per retry and reads the cluster's version once", async () => {
    const { camunda, commands } = commandsOver([TOPOLOGY, OPEN, JOB, RESOLUTION], [11, 12])

    await commands.retryIncident(IncidentId("7"))
    await commands.retryIncident(IncidentId("7"))

    expect(camunda.sentRoutes()).toEqual([...RETRIED, ...RETRIED.slice(1)])
    expect(camunda.bodiesOf("PATCH /jobs/400")).toEqual([
      { changeset: { retries: 1 }, operationReference: 11 },
      { changeset: { retries: 1 }, operationReference: 12 },
    ])
    expect(camunda.bodiesOf("POST /incidents/7/resolution")).toEqual([
      { operationReference: 11 },
      { operationReference: 12 },
    ])
  })

  test.each([
    "JOB_NO_RETRIES",
    "EXECUTION_LISTENER_NO_RETRIES",
    "TASK_LISTENER_NO_RETRIES",
    "AD_HOC_SUB_PROCESS_NO_RETRIES",
  ])("retries an incident of type %s, whose job ran out of retries", async (errorType) => {
    const { camunda, commands } = commandsOver([
      TOPOLOGY,
      { route: "GET /incidents/7", answer: incident("7", { errorType, jobKey: "401" }) },
      { route: "PATCH /jobs/401", answer: undefined },
      RESOLUTION,
    ])

    await commands.retryIncident(IncidentId("7"))

    expect(camunda.sentRoutes().slice(2)).toEqual([
      "PATCH /jobs/401",
      "POST /incidents/7/resolution",
    ])
  })
})

describe("a retry the cluster's incident does not take", () => {
  test.each<[string, RestRoute]>([
    [
      "that the cluster does not know",
      { route: "GET /incidents/7", answer: problem(404, "NOT_FOUND", "No incident 7.") },
    ],
    [
      "that is resolved",
      { route: "GET /incidents/7", answer: incident("7", { state: "RESOLVED" }) },
    ],
    ["that is pending", { route: "GET /incidents/7", answer: incident("7", { state: "PENDING" }) }],
  ])("is rejected for an incident %s, and nothing is written", async (_about, read) => {
    const { camunda, commands } = commandsOver([TOPOLOGY, read])

    const error = await writeRefusal(commands.retryIncident(IncidentId("7")))

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "rejected",
      false,
      "Incident 7 is not open on this cluster, so Pulse retried nothing.",
    ])
    expect(error.hint).toBeUndefined()
    expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7"])
  })

  test("is rejected for an id that is no key, asking for no incident", async () => {
    const { camunda, commands } = commandsOver([TOPOLOGY])

    const error = await refusal(commands.retryIncident(IncidentId("../7")))

    expect([error.failure, error.message]).toEqual([
      "rejected",
      "Incident ../7 is not open on this cluster, so Pulse retried nothing.",
    ])
    expect(camunda.sentRoutes()).toEqual(["GET /topology"])
  })

  test.each<[string, Readonly<Record<string, unknown>>]>([
    ["IO_MAPPING_ERROR", { errorType: "IO_MAPPING_ERROR", jobKey: undefined }],
    ["UNHANDLED_ERROR_EVENT", { errorType: "UNHANDLED_ERROR_EVENT" }],
    ["JOB_NO_RETRIES", { jobKey: undefined }],
  ])(
    "is rejected for an open %s incident without a job out of retries: fix its cause, then resolve it in Operate",
    async (errorType, fields) => {
      const { camunda, commands } = commandsOver([
        TOPOLOGY,
        { route: "GET /incidents/7", answer: incident("7", fields) },
      ])

      const error = await writeRefusal(commands.retryIncident(IncidentId("7")))

      expect([error.failure, error.mayHaveApplied]).toEqual(["rejected", false])
      expect([error.message, error.hint]).toEqual([
        `Incident 7 (${errorType}) names no job without retries, so Pulse retried nothing.`,
        ELSEWHERE,
      ])
      expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7"])
    },
  )
})

describe("a retry that cannot write", () => {
  test("over a transport that only reads, fails before it asks anything", async () => {
    const camunda = new FakeCamundaRest([])
    const commands = C8Commands.over(camunda, {
      wordsOf: IN_ITS_OWN_WORDS,
      operationReference: () => LARGEST_SAFE,
    })

    const error = await writeRefusal(commands.retryIncident(IncidentId("7")))

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "unsupported",
      false,
      "This connection only reads the cluster, so the change was not sent.",
    ])
    expect(camunda.requests).toEqual([])
  })

  test("on a cluster below 8.9, fails as its reads do, before it reads the incident", async () => {
    const { camunda, commands } = commandsOver([
      { route: "GET /topology", answer: { gatewayVersion: "8.8.45" } },
    ])

    const error = await refusal(commands.retryIncident(IncidentId("7")))

    expect(error).not.toBeInstanceOf(C8WriteError)
    expect([error.failure, error.message]).toEqual(["misconfigured", "the surface's misconfigured"])
    expect(camunda.sentRoutes()).toEqual(["GET /topology"])
  })

  test("when the incident's read fails, fails with the read's kind and writes nothing", async () => {
    const { camunda, commands } = commandsOver([
      TOPOLOGY,
      { route: "GET /incidents/7", answer: problem(500, "INTERNAL", "The search failed.") },
    ])

    const error = await refusal(commands.retryIncident(IncidentId("7")))

    expect(error).not.toBeInstanceOf(C8WriteError)
    expect(error.failure).toBe("engineFailure")
    expect(camunda.sentRoutes()).toEqual(["GET /topology", "GET /incidents/7"])
  })
})
