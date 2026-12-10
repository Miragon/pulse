import {
  InstanceId,
  RuntimeError,
  type RuntimeFailure,
  type VariableChange,
  type VariableChanges,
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
const RUNNING = { route: "GET /process-instances/200", answer: instance("200") }
const PUT = "PUT /element-instances/200/variables"
const WRITTEN = { route: PUT, answer: undefined }
const CHANGED = ["GET /topology", "GET /process-instances/200", PUT]
const BEYOND_2_53 = "9007199254740993"
const GRANT =
  "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

function changesOver(routes: readonly RestRoute[], references = [11, 12]) {
  const camunda = new WritingCamundaRest(routes)
  const minted = [...references]
  const commands: VariableChanges = C8Commands.over(camunda, {
    wordsOf: IN_ITS_OWN_WORDS,
    operationReference: () => minted.shift() ?? 0,
  })
  const change = (valueJson: string, extra: Partial<VariableChange> = {}, id = "200") =>
    commands.setVariable(InstanceId(id), { name: "amount", valueJson, ...extra })
  return { camunda, change }
}

async function refusal(change: Promise<void>): Promise<RuntimeError> {
  const error: unknown = await change.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!RuntimeError.is(error)) {
    throw new Error(`the change did not fail with a RuntimeError: ${String(error)}`)
  }
  return error
}

async function writeRefusal(change: Promise<void>): Promise<C8WriteError> {
  const error = await refusal(change)
  if (!(error instanceof C8WriteError)) {
    throw new Error(`the change did not fail with a C8WriteError: ${error.message}`)
  }
  return error
}

describe("a variable change on a cluster", () => {
  test("reads the instance running, then sets the variable in its own scope, one reference minted per change", async () => {
    const { camunda, change } = changesOver([TOPOLOGY, RUNNING, WRITTEN])

    await expect(change(" 43 ")).resolves.toBeUndefined()
    await change('"forty-four"')

    expect(camunda.sentRoutes()).toEqual([...CHANGED, ...CHANGED.slice(1)])
    expect(camunda.requests.filter(({ route }) => route === PUT).map(({ body }) => body)).toEqual([
      '{"variables":{"amount":43},"local":true,"operationReference":11}',
      '{"variables":{"amount":"forty-four"},"local":true,"operationReference":12}',
    ])
  })

  test.each([
    ["a number past 2^53", BEYOND_2_53],
    ["a JSON structure", '{"city":"Munich","zip":"80331","lines":[1,2]}'],
    ["null", "null"],
  ])("sends %s as written, every digit kept", async (_about, valueJson) => {
    const { camunda, change } = changesOver([TOPOLOGY, RUNNING, WRITTEN])

    await change(valueJson)

    expect(camunda.requests.at(-1)?.body).toBe(
      `{"variables":{"amount":${valueJson}},"local":true,"operationReference":11}`,
    )
  })

  test("names the variable as JSON text, whatever it holds", async () => {
    const { camunda, change } = changesOver([TOPOLOGY, RUNNING, WRITTEN])

    await change("1", { name: 'say "hi"' })

    expect(camunda.bodiesOf(PUT)).toEqual([
      { variables: { 'say "hi"': 1 }, local: true, operationReference: 11 },
    ])
  })
})

const NO_JSON = "The new value of amount is not valid JSON, so Pulse changed nothing."

describe("a variable change refused before it is sent", () => {
  test.each<{
    about: string
    change: Partial<VariableChange> & { valueJson: string }
    message: string
    hint?: string
  }>([
    {
      about: "a type, which a cluster keeps none of",
      change: { valueJson: "43", type: "Long" },
      message:
        "A cluster keeps no type of variable amount, only its JSON value, so Pulse changed nothing.",
      hint: "Send the value alone, without a type.",
    },
    { about: "a value that is no JSON", change: { valueJson: "forty-three" }, message: NO_JSON },
    {
      about: "a value that would close the body",
      change: { valueJson: '1},"local":false,"x":{' },
      message: NO_JSON,
    },
    {
      about: "a blank name",
      change: { valueJson: "43", name: " " },
      message: "A variable needs a name, so Pulse changed nothing.",
    },
  ])("with $about asks nothing", async ({ change: { valueJson, ...extra }, message, hint }) => {
    const { camunda, change } = changesOver([])

    const error = await writeRefusal(change(valueJson, extra))

    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      false,
      message,
      hint,
    ])
    expect(camunda.requests).toEqual([])
  })

  test.each<[string, RestRoute]>([
    [
      "an instance the cluster does not know",
      { route: "GET /process-instances/200", answer: problem(404, "NOT_FOUND", "None.") },
    ],
    [
      "a completed instance",
      { route: "GET /process-instances/200", answer: instance("200", { state: "COMPLETED" }) },
    ],
    [
      "a terminated instance",
      { route: "GET /process-instances/200", answer: instance("200", { state: "TERMINATED" }) },
    ],
  ])("is rejected for %s, and nothing is written", async (_about, read) => {
    const { camunda, change } = changesOver([TOPOLOGY, read])

    const error = await writeRefusal(change("43"))

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      "rejected",
      false,
      "Instance 200 is not running on this cluster, so Pulse changed nothing.",
    ])
    expect(camunda.sentRoutes()).toEqual(CHANGED.slice(0, 2))
  })

  test("is rejected for an id that is no key, asking for no instance", async () => {
    const { camunda, change } = changesOver([TOPOLOGY])

    const error = await refusal(change("43", {}, "../200"))

    expect([error.failure, error.message]).toEqual([
      "rejected",
      "Instance ../200 is not running on this cluster, so Pulse changed nothing.",
    ])
    expect(camunda.sentRoutes()).toEqual(["GET /topology"])
  })

  test("over a transport that only reads, fails before it asks anything", async () => {
    const camunda = new FakeCamundaRest([])
    const commands = C8Commands.over(camunda, {
      wordsOf: IN_ITS_OWN_WORDS,
      operationReference: () => 11,
    })

    const error = await writeRefusal(
      commands.setVariable(InstanceId("200"), { name: "amount", valueJson: "43" }),
    )

    expect([error.failure, error.message]).toEqual([
      "unsupported",
      "This connection only reads the cluster, so the change was not sent.",
    ])
    expect(camunda.requests).toEqual([])
  })

  test("when the instance's read fails, fails with the read's kind and writes nothing", async () => {
    const { camunda, change } = changesOver([
      TOPOLOGY,
      { route: "GET /process-instances/200", answer: problem(500, "INTERNAL", "Failed.") },
    ])

    const error = await refusal(change("43"))

    expect(error).not.toBeInstanceOf(C8WriteError)
    expect(error.failure).toBe("engineFailure")
    expect(camunda.sentRoutes()).toEqual(CHANGED.slice(0, 2))
  })
})

describe("a variable change the cluster refuses", () => {
  test.each<[string, ReturnType<typeof problem>, RuntimeFailure, boolean]>([
    ["a 409, the wrong state", problem(409, "INVALID_STATE", "No."), "rejected", false],
    ["a 400, an argument it refuses", problem(400, "INVALID_ARGUMENT", "No."), "rejected", false],
    ["a 403 of the cluster", problem(403, "FORBIDDEN", "Unauthorized."), "forbidden", false],
    [
      "a 503, its backpressure",
      problem(503, "RESOURCE_EXHAUSTED", "Busy."),
      "engineFailure",
      false,
    ],
    [
      "a 504, listeners past the time",
      problem(504, "DEADLINE_EXCEEDED", "Late."),
      "engineFailure",
      true,
    ],
  ])("with %s: %s, may have applied %s, sent once", async (_about, answer, kind, unsure) => {
    const { camunda, change } = changesOver([TOPOLOGY, RUNNING, { route: PUT, answer }])

    const error = await writeRefusal(change("43"))

    expect([error.failure, error.mayHaveApplied, error.message]).toEqual([
      kind,
      unsure,
      unsure ? `[the cluster's ${kind}]. ${MAY_HAVE_APPLIED}` : `[the cluster's ${kind}]`,
    ])
    expect(error.hint).toBe(kind === "forbidden" ? GRANT : undefined)
    expect(camunda.sentRoutes()).toEqual(CHANGED)
  })

  test("with a 404 for an instance the search still showed running: ended since, nothing changed", async () => {
    const { change } = changesOver([
      TOPOLOGY,
      RUNNING,
      { route: PUT, answer: problem(404, "NOT_FOUND", "No such element was found.") },
    ])

    const error = await writeRefusal(change("43"))

    expect([error.failure, error.mayHaveApplied, error.message, error.hint]).toEqual([
      "rejected",
      false,
      "Instance 200 ended before the change reached it, though the cluster's search still showed it running. Pulse changed nothing.",
      "The cluster's search shows a change a few seconds late, so refresh to see the instance's state.",
    ])
  })
})
