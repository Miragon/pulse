import {
  InstanceId,
  RuntimeError,
  type InstanceCancellations,
  type RuntimeFailure,
} from "@miragon/pulse-engine-core"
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
import { instance } from "../support/rows.js"

const IN_ITS_OWN_WORDS: C8WordsOf = (_error, kind) => ({ message: `[the cluster's ${kind}]` })
const READ = "GET /process-instances/200"
const RUNNING = { route: READ, answer: instance("200", { rootProcessInstanceKey: "200" }) }
const POST = "POST /process-instances/200/cancellation"
const CANCELLED = { route: POST, answer: undefined }
const SENT = ["GET /topology", READ, POST]
const REASON = "The order was withdrawn."
const GRANT =
  "This change needs the permission CANCEL_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

function cancelsOver(routes: readonly RestRoute[], references = [11, 12]) {
  const camunda = new WritingCamundaRest(routes)
  const minted = [...references]
  const commands: InstanceCancellations = C8Commands.over(camunda, {
    wordsOf: IN_ITS_OWN_WORDS,
    operationReference: () => minted.shift() ?? 0,
  })
  const cancel = (id = "200", reason = REASON) => commands.cancelInstance(InstanceId(id), reason)
  return { camunda, cancel }
}

async function writeRefusal(cancel: Promise<void>): Promise<C8WriteError> {
  const error: unknown = await cancel.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof C8WriteError)) {
    throw new Error(`the cancel did not fail with a C8WriteError: ${String(error)}`)
  }
  return error
}

describe("a cancel on a cluster", () => {
  test("reads the instance a running root, then cancels it with one reference minted per cancel", async () => {
    const { camunda, cancel } = cancelsOver([TOPOLOGY, RUNNING, CANCELLED])

    await expect(cancel()).resolves.toBeUndefined()
    await cancel()

    expect(camunda.sentRoutes()).toEqual([...SENT, ...SENT.slice(1)])
    expect(camunda.requests.filter(({ route }) => route === POST).map(({ body }) => body)).toEqual([
      '{"operationReference":11}',
      '{"operationReference":12}',
    ])
  })

  test("sends no reason: a cluster keeps none, so the caller's own record holds it", async () => {
    const { camunda, cancel } = cancelsOver([TOPOLOGY, RUNNING, CANCELLED])

    await cancel("200", "A reason the cluster never sees.")

    expect(camunda.bodiesOf(POST)).toEqual([{ operationReference: 11 }])
  })
})

describe("a cancel refused before it is sent", () => {
  test("with a blank reason asks nothing", async () => {
    const { camunda, cancel } = cancelsOver([])

    const error = await writeRefusal(cancel("200", "  "))

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "rejected",
      false,
      "A cancel of instance 200 needs a reason, so Pulse cancelled nothing.",
    ])
    expect(camunda.requests).toEqual([])
  })

  test.each<[string, RestRoute]>([
    [
      "an instance the cluster does not know",
      { route: READ, answer: problem(404, "NOT_FOUND", "None.") },
    ],
    ["a completed instance", { route: READ, answer: instance("200", { state: "COMPLETED" }) }],
    ["a terminated instance", { route: READ, answer: instance("200", { state: "TERMINATED" }) }],
  ])("is rejected for %s, and nothing is cancelled", async (_about, read) => {
    const { camunda, cancel } = cancelsOver([TOPOLOGY, read])

    const error = await writeRefusal(cancel())

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "rejected",
      false,
      "Instance 200 is not running on this cluster, so Pulse cancelled nothing.",
    ])
    expect(camunda.sentRoutes()).toEqual(SENT.slice(0, 2))
  })

  test.each([
    [
      "its root, which the cluster names",
      { parentProcessInstanceKey: "150", rootProcessInstanceKey: "100" },
      "100",
    ],
    ["its caller, where the cluster names no root", { parentProcessInstanceKey: "150" }, "150"],
  ])("is rejected for a called instance, naming %s", async (_about, keys, root) => {
    const { camunda, cancel } = cancelsOver([
      TOPOLOGY,
      { route: READ, answer: instance("200", keys) },
    ])

    const error = await writeRefusal(cancel())

    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      false,
      `Instance 200 was called by root instance ${root}, and a cluster cancels a root instance alone, so Pulse cancelled nothing.`,
      `Cancel root instance ${root}: the instances it called end with it.`,
    ])
    expect(camunda.sentRoutes()).toEqual(SENT.slice(0, 2))
  })

  test("over a transport that only reads, fails before it asks anything", async () => {
    const camunda = new FakeCamundaRest([])
    const commands = C8Commands.over(camunda, {
      wordsOf: IN_ITS_OWN_WORDS,
      operationReference: () => 11,
    })

    const error = await writeRefusal(commands.cancelInstance(InstanceId("200"), REASON))

    expect([error.failure, error.message]).toEqual([
      "unsupported",
      "This connection only reads the cluster, so the change was not sent.",
    ])
    expect(camunda.requests).toEqual([])
  })

  test("is rejected for an id that is no key, asking for no instance", async () => {
    const { camunda, cancel } = cancelsOver([TOPOLOGY])

    const error = await writeRefusal(cancel("../200"))

    expect(error.message).toBe(
      "Instance ../200 is not running on this cluster, so Pulse cancelled nothing.",
    )
    expect(camunda.sentRoutes()).toEqual(["GET /topology"])
    expect(error).toBeInstanceOf(RuntimeError)
  })
})

describe("a cancel the cluster refuses", () => {
  test.each<[string, ReturnType<typeof problem>, RuntimeFailure, boolean]>([
    [
      "a 409, a called or terminating instance",
      problem(409, "INVALID_STATE", "No."),
      "rejected",
      false,
    ],
    ["a 400, a reference it refuses", problem(400, "INVALID_ARGUMENT", "No."), "rejected", false],
    ["a 403 of the cluster", problem(403, "FORBIDDEN", "Insufficient."), "forbidden", false],
    ["a 503, its backpressure", problem(503, "UNAVAILABLE", "Busy."), "engineFailure", false],
    [
      "a 504, listeners past the time",
      problem(504, "DEADLINE_EXCEEDED", "Late."),
      "engineFailure",
      true,
    ],
  ])("with %s: %s, may have applied %s, sent once", async (_about, answer, kind, unsure) => {
    const { camunda, cancel } = cancelsOver([TOPOLOGY, RUNNING, { route: POST, answer }])

    const error = await writeRefusal(cancel())

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      kind,
      unsure,
      unsure ? `[the cluster's ${kind}]. ${MAY_HAVE_APPLIED}` : `[the cluster's ${kind}]`,
    ])
    expect(error.hint).toBe(kind === "forbidden" ? GRANT : undefined)
    expect(camunda.sentRoutes()).toEqual(SENT)
  })

  test("with a 404 for an instance the search still showed running: ended since, nothing cancelled", async () => {
    const { cancel } = cancelsOver([
      TOPOLOGY,
      RUNNING,
      {
        route: POST,
        answer: problem(
          404,
          "NOT_FOUND",
          "Expected to cancel a process instance with key '200', but no such process was found",
        ),
      },
    ])

    const error = await writeRefusal(cancel())

    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      false,
      "Instance 200 ended before the cancel reached it, though the cluster's search still showed it running. Pulse cancelled nothing.",
      "The cluster's search shows a change a few seconds late, so refresh to see the instance's state.",
    ])
  })
})
