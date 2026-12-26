import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import {
  currentOperationReference,
  getMcpRequestInfo,
  runWithMcpRequestInfo,
} from "./request-context.js"
import { recordingModuleServer } from "./testing/module-server.js"
import { createToolRegistrar, type ToolConfig } from "./tool-registrar.js"
import { endOpenWrites } from "./write-audit.js"

/**
 * The write audit line (W6 of #842): the registrar logs one line per call of a write, whatever it
 * answered, and none for a read.
 */

let log: MockInstance<(line: string) => void>

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const lines = () => log.mock.calls.map(([line]) => String(line))

/** The lines with each reference as `ref=N`. */
const stableLines = () => lines().map((line) => line.replace(/ ref=\d+ /, " ref=N "))

const shape = { incidentId: z.string(), engine: z.string().optional() }
const WRITE = { destructiveHint: false }

/** `tool` registered alone and called with `args` as alice, with her bearer token. */
async function callAsAlice(
  tool: Partial<ToolConfig<object, typeof shape>>,
  args: Record<string, unknown> = { incidentId: "i-1", engine: "prod-a" },
) {
  const recording = recordingModuleServer()
  createToolRegistrar(
    recording.server,
    {},
  )({
    name: "engine_resolve_incident",
    description: "",
    inputSchema: shape,
    annotations: WRITE,
    audit: { targets: ["incidentId"], engine: (call) => call.engine },
    handler: () => Promise.resolve({ success: true }),
    ...tool,
  })
  const info = { authUserId: "alice", authorization: "Bearer alice-token-1234" }
  return runWithMcpRequestInfo(info, () => recording.tool("engine_resolve_incident").call(args))
}

/** A failure the transport gave as the cause of the engine module's error. */
function transportCaused(mayHaveApplied: boolean): Error {
  const failure = Object.assign(new Error("connection failed"), { mayHaveApplied })
  return new Error("connection to engine prod-a failed", { cause: failure })
}

describe("the write audit line of a registrar tool", () => {
  it("logs a write once it answered: tool, outcome, reference, engine, caller and target", async () => {
    const result = await callAsAlice({})
    expect(result.isError).toBeUndefined()
    expect(stableLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="prod-a" caller="alice" incidentId="i-1"',
    ])
  })

  it("logs no read, and a write without an audit config by its tool, outcome and reference", async () => {
    await callAsAlice({ annotations: { readOnlyHint: true } })
    expect(lines()).toEqual([])
    await callAsAlice({ annotations: undefined, audit: undefined })
    expect(stableLines()).toEqual([
      'write engine_resolve_incident done ref=N engine=- caller="alice"',
    ])
  })

  it("logs a refused write as refused, by the tool's own rule", async () => {
    const refusal = Object.assign(new Error("Engine prod-a is read-only."), {
      code: "ENGINE_READ_ONLY",
    })
    const result = await callAsAlice({
      audit: { targets: ["incidentId"], refused: (error) => error === refusal },
      handler: () => Promise.reject(refusal),
    })
    expect(result.isError).toBe(true)
    expect(result.content[0].text).toBe("[ENGINE_READ_ONLY] Engine prod-a is read-only.")
    expect(stableLines()).toEqual([
      'write engine_resolve_incident refused ref=N engine=- caller="alice" incidentId="i-1"',
    ])
  })

  it("logs a failed write as failed, and one the transport says may have applied as such", async () => {
    const refused = () => true
    await callAsAlice({ handler: () => Promise.reject(new Error("[500] boom")) })
    await callAsAlice({ handler: () => Promise.reject(transportCaused(false)) })
    await callAsAlice({
      audit: { refused },
      handler: () => Promise.reject(transportCaused(true)),
    })
    await callAsAlice({
      handler: () => Promise.reject(Object.assign(new Error("504"), { mayHaveApplied: true })),
    })
    expect(stableLines().map((line) => line.split(" ").slice(0, 3).join(" "))).toEqual([
      "write engine_resolve_incident failed",
      "write engine_resolve_incident failed",
      "write engine_resolve_incident may-have-applied",
      "write engine_resolve_incident may-have-applied",
    ])
  })

  it("takes the outermost word on it: a write that never got its token was not sent", async () => {
    const unsent = new Error("no token", { cause: transportCaused(true) })
    await callAsAlice({
      handler: () => Promise.reject(Object.assign(unsent, { mayHaveApplied: false })),
    })
    expect(stableLines()).toEqual([expect.stringMatching(/^write engine_resolve_incident failed /)])
  })

  it("looks for the transport's word through a bounded chain of causes", async () => {
    const looped: Error & { cause?: unknown } = new Error("loop")
    looped.cause = looped
    await callAsAlice({ handler: () => Promise.reject(looped) })
    await callAsAlice({ handler: () => Promise.reject(new Error("no cause", { cause: null })) })
    expect(stableLines().map((line) => line.split(" ")[2])).toEqual(["failed", "failed"])
  })

  it("mints a reference per write, which the handler reads and its line names", async () => {
    const seen: (number | undefined)[] = []
    const handler = () => {
      seen.push(currentOperationReference())
      return Promise.resolve({})
    }
    await callAsAlice({ handler })
    await callAsAlice({ handler })
    await callAsAlice({ handler, annotations: { readOnlyHint: true } })
    const [first, second, read] = seen
    expect(lines().map((line) => Number(/ ref=(\d+) /.exec(line)?.[1]))).toEqual([first, second])
    expect(first).not.toBe(second)
    for (const reference of [first, second]) {
      expect(Number.isSafeInteger(reference) && Number(reference) >= 1).toBe(true)
    }
    expect(read).toBeUndefined()
    expect(currentOperationReference()).toBeUndefined()
  })

  it("names no caller without the server's OAuth, and never hands the SDK its config", async () => {
    const recording = recordingModuleServer()
    createToolRegistrar(
      recording.server,
      {},
    )({
      name: "notes_add_note",
      description: "",
      audit: { targets: [] },
      handler: () => Promise.resolve(null),
    })
    await recording.tool("notes_add_note").call({})
    expect(stableLines()).toEqual(["write notes_add_note done ref=N engine=- caller=-"])
    expect(recording.tool("notes_add_note").config).not.toHaveProperty("audit")
  })
})

describe("what a write's audit line and its plan name of a list of objects and of a flag", () => {
  const topics = z.array(z.object({ topicName: z.string(), lockDuration: z.number() }))
  const input = { workerId: z.string(), topics: topics.optional(), all: z.boolean().optional() }

  /** A worker's fetch, planned and then written, its plan's targets beside the lines it left. */
  async function fetchAndLock(args: Record<string, unknown>) {
    const recording = recordingModuleServer()
    createToolRegistrar(
      recording.server,
      {},
    )({
      name: "engine_fetch_and_lock",
      description: "",
      inputSchema: input,
      annotations: { destructiveHint: true },
      audit: {
        targets: ["workerId", { list: "topics", by: ["topicName", "lockDuration"] }, "all"],
      },
      handler: () => Promise.resolve({}),
    })
    const call = (more: object) =>
      recording.tool("engine_fetch_and_lock").call({ ...args, ...more })
    const { plan, planToken } = (await call({})).structuredContent as {
      plan: { targets: object }
      planToken: string
    }
    await call({ planToken })
    return plan.targets
  }

  const mail = { topicName: "mail", lockDuration: 300_000 }

  it("names each entry by its members that are texts, never the entry whole", async () => {
    const targets = await fetchAndLock({ workerId: "w-1", topics: [mail, { topicName: "sms" }] })
    expect(targets).toEqual({ workerId: "w-1", topics: ["mail", "sms"] })
    expect(stableLines()).toEqual([
      'write engine_fetch_and_lock done ref=N engine=- caller=- workerId="w-1" topics=["mail","sms"]',
    ])
  })

  it("names a flag only where it is set, and nothing of a list left out", async () => {
    expect(await fetchAndLock({ workerId: "w-1", all: false })).toEqual({ workerId: "w-1" })
    expect(await fetchAndLock({ workerId: "w-1", all: true })).toEqual({
      workerId: "w-1",
      all: true,
    })
    const head = 'write engine_fetch_and_lock done ref=N engine=- caller=- workerId="w-1"'
    expect(stableLines()).toEqual([head, `${head} all=true`])
  })

  it("never drops the line of a write over an entry that is no object", async () => {
    await fetchAndLock({ workerId: "w-1", topics: [null, "mail"] })
    expect(stableLines()).toEqual([
      'write engine_fetch_and_lock done ref=N engine=- caller=- workerId="w-1" topics=["",""]',
    ])
  })
})

describe("a write still open when its server stops", () => {
  /** A write as alice that stays open until `settle` ends it. */
  function openWrite(annotations: object = WRITE) {
    let settle!: { resolve: () => void; reject: (error: Error) => void }
    const answer = callAsAlice({
      annotations,
      audit: {
        targets: ["incidentId"],
        engine: (call) => call.engine,
        mask: (text) => `${text} as ${String(getMcpRequestInfo()?.authUserId)}`,
      },
      handler: () =>
        new Promise((resolve, reject) => {
          settle = { resolve: () => resolve({}), reject }
        }),
    })
    return { answer, settle: () => settle }
  }

  it("leaves its line may-have-applied, by the caller of its own request, and never a second", async () => {
    const [answered, failed] = [openWrite(), openWrite()]
    await vi.waitFor(() => expect(failed.settle()).toBeDefined())
    expect(lines()).toEqual([])
    endOpenWrites()
    const line =
      'write engine_resolve_incident may-have-applied ref=N engine="prod-a as alice" ' +
      'caller="alice as alice" incidentId="i-1 as alice"'
    expect(stableLines()).toEqual([line, line])
    answered.settle().resolve()
    failed.settle().reject(new Error("closed"))
    await Promise.all([answered.answer, failed.answer])
    endOpenWrites()
    expect(lines()).toHaveLength(2)
  })

  it("leaves nothing more of a write that answered, and nothing of a read", async () => {
    await callAsAlice({})
    const read = openWrite({ readOnlyHint: true })
    endOpenWrites()
    expect(stableLines().map((line) => line.split(" ")[2])).toEqual(["done"])
    await vi.waitFor(() => expect(read.settle()).toBeDefined())
    read.settle().resolve()
    await read.answer
    expect(lines()).toHaveLength(1)
  })
})

describe("a write audit hook that throws", () => {
  const thrower = () => {
    throw new TypeError("Cannot read properties of undefined")
  }

  it("never fails a write that applied: its line names no engine", async () => {
    const applied: string[] = []
    const result = await callAsAlice({
      audit: { targets: ["incidentId"], engine: thrower },
      handler: (_client, args) => {
        applied.push(args.incidentId)
        return Promise.resolve({ success: true })
      },
    })
    expect(applied).toEqual(["i-1"])
    expect(result.isError).toBeUndefined()
    expect(stableLines()).toEqual([
      'write engine_resolve_incident done ref=N engine=- caller="alice" incidentId="i-1"',
    ])
  })

  it("withholds each text its mask cannot mask, whole", async () => {
    const result = await callAsAlice({
      audit: { targets: ["incidentId"], engine: (call) => call.engine, mask: thrower },
    })
    expect(result.isError).toBeUndefined()
    expect(stableLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="***" caller="***" incidentId="***"',
    ])
  })

  it("logs a failure its rule cannot class as failed, and answers the handler's error", async () => {
    const result = await callAsAlice({
      audit: { refused: thrower },
      handler: () => Promise.reject(new Error("Engine prod-a answered 500.")),
    })
    expect(result.isError).toBe(true)
    expect(result.content[0].text).toBe("Engine prod-a answered 500.")
    expect(stableLines()).toEqual([
      'write engine_resolve_incident failed ref=N engine=- caller="alice"',
    ])
  })
})
