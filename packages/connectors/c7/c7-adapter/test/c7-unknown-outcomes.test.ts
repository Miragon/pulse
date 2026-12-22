import {
  BulkOperationId,
  ElementId,
  IncidentId,
  InstanceId,
  RuntimeError,
  type ProcessCommands,
} from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { C7Adapter } from "../src/index.js"
import { engineFailure, jsonAnswer, REST_URL } from "./support/fake-engine-rest.js"

const MAY_HAVE_APPLIED =
  "The engine may have applied the change, so check its state before you try again."
const NETWORK_HINT = "Check the network path to the engine, such as a proxy, a VPN or a firewall."
const INSTANCE = InstanceId("pi-1")
const INCIDENT = IncidentId("inc-1")
const BATCH = BulkOperationId("batch-1")
const CHARGE = "Activity_Charge"
const SUSPEND = "PUT /batch/batch-1/suspended"
const DELETE = "DELETE /batch/batch-1"
const RUNNING = {
  id: "batch-1",
  type: "instance-deletion",
  totalJobs: 3,
  invocationsPerBatchJob: 1,
  completedJobs: 0,
  failedJobs: 0,
  suspended: false,
}

const READS: Readonly<Record<string, unknown>> = {
  "GET /incident/inc-1": { id: "inc-1", incidentType: "failedJob", configuration: "job-1" },
  "GET /process-instance/pi-1/activity-instances": {
    id: "pi-1",
    activityId: "Process_Order",
    childActivityInstances: [{ id: "charge-1", activityId: CHARGE }],
  },
  "GET /batch/statistics": [RUNNING],
}

interface Command {
  readonly write: string
  readonly run: (commands: ProcessCommands) => Promise<unknown>
}

const COMMANDS: Readonly<Record<string, Command>> = {
  "the retry of an incident": {
    write: "PUT /job/job-1/retries",
    run: (commands) => commands.retryIncident(INCIDENT),
  },
  "the change of a variable": {
    write: "PUT /process-instance/pi-1/variables/amount",
    run: (commands) => commands.setVariable(INSTANCE, { name: "amount", valueJson: "43" }),
  },
  "a move": {
    write: "POST /process-instance/pi-1/modification",
    run: (commands) =>
      commands.moveToken(INSTANCE, {
        fromElementId: ElementId(CHARGE),
        toElementId: ElementId("Activity_Review"),
        reason: "hotfix",
      }),
  },
  "a stop": { write: SUSPEND, run: (commands) => commands.stopBulkOperation(BATCH) },
}

type Answering = () => Response | Promise<Response>

const PAGE = "<html><h1>504 Gateway Time-out</h1></html>"
const page: Answering = () =>
  new Response(PAGE, { status: 504, headers: { "Content-Type": "text/html" } })
const badGateway: Answering = () => new Response("", { status: 502 })
const failingWith =
  (code: string): Answering =>
  () =>
    Promise.reject(
      Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error(code), { code }),
      }),
    )

function engineWith(answers: Readonly<Record<string, Answering>>) {
  const sent: string[] = []
  const send: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname.replace(new URL(REST_URL).pathname, "")
    const route = `${request.method} ${path}`
    sent.push(route)
    return answers[route]?.() ?? jsonAnswer(READS[route] ?? {})
  }
  const connection = { endpoint: REST_URL, credentials: { kind: "none" } } as const
  return { commands: new C7Adapter(send).commands({ ...connection, timeoutMs: 1000 }), sent }
}

async function failureOf(attempt: Promise<unknown>) {
  const error = await attempt.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  if (!(error instanceof RuntimeError)) {
    throw new Error(`no runtime error: ${String(error)}`)
  }
  const { failure, message, hint } = error
  return { failure, message, hint }
}

describe.each(Object.entries(COMMANDS))("%s", (_name, { write, run }) => {
  test.each([
    ["a proxy's 504 page", page, "HTTP 504 Gateway Timeout"],
    ["an empty 502", badGateway, "HTTP 502 Bad Gateway"],
  ])("answered with %s is no refusal: it may have been applied", async (_about, answer, line) => {
    const { commands, sent } = engineWith({ [write]: answer })

    expect(await failureOf(run(commands))).toEqual({
      failure: "engineFailure",
      message: expect.stringMatching(new RegExp(`^${line}`, "u")) as string,
      hint: MAY_HAVE_APPLIED,
    })
    expect(sent.filter((route) => route === write)).toHaveLength(1)
  })

  test("answered with an exception of the engine's is refused", async () => {
    const { commands } = engineWith({
      [write]: () => engineFailure(500, "ProcessEngineException", "boom"),
    })

    expect(await failureOf(run(commands))).toEqual({
      failure: "rejected",
      message: "HTTP 500 Internal Server Error: boom",
      hint: undefined,
    })
  })

  test.each([
    ["the connection broke", failingWith("ECONNRESET"), `${MAY_HAVE_APPLIED} ${NETWORK_HINT}`],
    ["nobody was reached", failingWith("ECONNREFUSED"), undefined],
  ])("fails as unreachable when %s, saying whether it left", async (_about, answer, hint) => {
    const { commands } = engineWith({ [write]: answer })

    expect(await failureOf(run(commands))).toMatchObject({ failure: "unreachable", hint })
  })

  test("may have been applied when the engine does not answer in time", async () => {
    vi.useFakeTimers()
    try {
      const { commands } = engineWith({ [write]: () => new Promise<Response>(() => undefined) })
      const failed = failureOf(run(commands))
      await vi.advanceTimersByTimeAsync(5000)
      expect(await failed).toMatchObject({ failure: "unreachable", hint: MAY_HAVE_APPLIED })
    } finally {
      vi.useRealTimers()
    }
  })

  test.each([
    ["no JSON", () => new Response("<html>login</html>")],
    [
      "more than 64 MiB",
      () => new Response("x", { headers: { "Content-Length": String(65 * 1024 * 1024) } }),
    ],
  ])("may have been applied when it is answered with %s", async (_about, answer) => {
    const { commands } = engineWith({ [write]: answer })

    expect(await failureOf(run(commands))).toMatchObject({
      failure: "unexpectedResponse",
      hint: MAY_HAVE_APPLIED,
    })
  })
})

describe("a read before a write", () => {
  test.each([
    ["the retry of an incident", "GET /incident/inc-1"],
    ["a move", "GET /process-instance/pi-1/activity-instances"],
  ])("of %s answered 504 never says the change may have been applied", async (name, read) => {
    const { commands, sent } = engineWith({ [read]: page })
    const command = COMMANDS[name]

    expect(command && (await failureOf(command.run(commands)))).toMatchObject({
      failure: "engineFailure",
      hint: undefined,
    })
    expect(sent).toEqual([read])
  })
})

describe("a stop whose outcome is unknown", () => {
  const halted: Answering = () => jsonAnswer([{ ...RUNNING, suspended: true }])

  test("reads the batch and goes on where the engine halted it", async () => {
    const { commands, sent } = engineWith({ [SUSPEND]: page, "GET /batch/statistics": halted })

    await commands.stopBulkOperation(BATCH)

    expect(sent).toEqual([SUSPEND, "GET /batch/statistics", DELETE])
  })

  test("counts as stopped when the delete got lost and the batch stays suspended", async () => {
    const { commands, sent } = engineWith({
      [DELETE]: badGateway,
      "GET /batch/statistics": halted,
    })

    await commands.stopBulkOperation(BATCH)

    expect(sent).toEqual([SUSPEND, DELETE, "GET /batch/statistics"])
  })

  test("stays unknown when the batch cannot be read either", async () => {
    const { commands } = engineWith({ [SUSPEND]: badGateway, "GET /batch/statistics": badGateway })

    expect(await failureOf(commands.stopBulkOperation(BATCH))).toEqual({
      failure: "engineFailure",
      message: "HTTP 502 Bad Gateway",
      hint: MAY_HAVE_APPLIED,
    })
  })

  test("says why the batch cannot be read after a refusal", async () => {
    const { commands } = engineWith({
      [SUSPEND]: () => engineFailure(400, "InvalidRequestException", "Unable to suspend batch"),
      "GET /batch/statistics": failingWith("ECONNREFUSED"),
    })

    expect(await failureOf(commands.stopBulkOperation(BATCH))).toMatchObject({
      failure: "unreachable",
      hint: undefined,
    })
  })
})

describe("the submit of a bulk write", () => {
  const SUBMIT = "POST /process-instance/delete"

  test.each([
    ["answered with a proxy's 504 page", page, "engineFailure", undefined],
    ["whose connection broke", failingWith("ECONNRESET"), "unreachable", NETWORK_HINT],
  ])(
    "%s keeps its outcome open, which the runtime view's strip says in its own words",
    async (_about, answer, failure, hint) => {
      const { commands, sent } = engineWith({ [SUBMIT]: answer })

      expect(await failureOf(commands.cancelInstances([INSTANCE]))).toMatchObject({ failure, hint })
      expect(sent).toEqual([SUBMIT])
    },
  )
})
