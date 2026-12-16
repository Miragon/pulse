import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import { createPlanSigner } from "./plan-token.js"
import { runWithMcpRequestInfo } from "./request-context.js"
import { recordingModuleServer } from "./testing/module-server.js"
import { createToolRegistrar, registeringWith, type ToolConfig } from "./tool-registrar.js"
import { needsPlan } from "./write-plan.js"

/**
 * Plan-then-confirm in the registrar (W7 (c) of #842): a destructive or bulk write answers its
 * first call with a plan and sends nothing; only a second call that carries the plan's token runs
 * its handler, and only that call leaves an audit line, but for a first call refused before its
 * plan answered, which leaves the line `refused` its write would (S3).
 */

let log: MockInstance<(line: string) => void>

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const shape = {
  processInstanceId: z.string(),
  skipSubprocesses: z.boolean().optional(),
  engine: z.string().optional(),
}
type Args = z.infer<z.ZodObject<typeof shape>>

/** The engines a call may go to: where it routes without `engine`, and their environments. */
const ENGINES: Record<string, string> = { "prod-a": "prod", "test-a": "test" }
const DEFAULT_ENGINE = "prod-a"

/** The refusal of an engine the call cannot go to, before anything is sent. */
const UNKNOWN_ENGINE = "UNKNOWN_ENGINE"
const refusedBefore = (error: unknown) => (error as { code?: unknown }).code === UNKNOWN_ENGINE

/** Where a call goes, as a module's plan target routes it: an unknown engine refused. */
function targetOf(args: { engine?: string }) {
  const engine = args.engine ?? DEFAULT_ENGINE
  if (!(engine in ENGINES)) throw Object.assign(new Error("unknown"), { code: UNKNOWN_ENGINE })
  return { engine, environment: ENGINES[engine] }
}

/** A cancel the house way: destructive, its target audited, its request and engine planned. */
function cancelTool(handler: (client: object, args: Args) => Promise<unknown>) {
  return {
    name: "engine_delete_process_instance",
    description: "",
    inputSchema: shape,
    annotations: { destructiveHint: true },
    audit: {
      targets: ["processInstanceId"],
      engine: (args) => args.engine ?? DEFAULT_ENGINE,
      refused: refusedBefore,
    },
    plan: {
      requests: (args) => [
        { method: "DELETE", path: `/process-instance/${args.processInstanceId}` },
      ],
      target: targetOf,
      routedBy: "engine",
    },
    handler,
  } satisfies ToolConfig<object, typeof shape>
}

/** The cancel registered alone, its handler recording each call, and a call as `caller`. */
function registered(plans = createPlanSigner()) {
  const recording = recordingModuleServer()
  const sent: Args[] = []
  createToolRegistrar(
    recording.server,
    {},
    { plans },
  )(
    cancelTool((_client, args) => {
      sent.push(args)
      return Promise.resolve({ success: true, processInstanceId: args.processInstanceId })
    }),
  )
  const call = (args: Record<string, unknown>, caller = "alice") =>
    runWithMcpRequestInfo({ authUserId: caller, authorization: `Bearer ${caller}` }, () =>
      recording.tool("engine_delete_process_instance").call(args),
    )
  return { recording, sent, call, plans }
}

const json = (result: { content: { text: string }[] }) =>
  JSON.parse(result.content[0].text) as Record<string, unknown> & { planToken: string }

const stableLines = () =>
  log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))

describe("which registrar tools plan first", () => {
  const tool = (annotations: object, targets: string[] = [], inputSchema: object = {}) =>
    needsPlan({ name: "t", annotations, inputSchema, audit: { targets } } as never)

  it("a write whose annotations say destructiveHint: true", () => {
    expect(tool({ destructiveHint: true })).toBe(true)
    expect(tool({ destructiveHint: true, openWorldHint: true })).toBe(true)
  })

  it("not a write that leaves the hint out, unless bulk: its module states it", () => {
    expect(tool({ openWorldHint: true })).toBe(false)
    expect(tool({})).toBe(false)
    expect(needsPlan({ name: "t" })).toBe(false)
  })

  it("a bulk write: one whose audit names a list of ids, optional or not, among its targets", () => {
    const ids = { jobIds: z.array(z.string()), more: z.array(z.string()).optional().default([]) }
    expect(tool({ destructiveHint: false }, ["jobIds"], ids)).toBe(true)
    expect(tool({ destructiveHint: false }, ["more"], ids)).toBe(true)
  })

  it("no read, and no write that is neither destructive nor bulk", () => {
    expect(tool({ readOnlyHint: true, destructiveHint: true })).toBe(false)
    expect(tool({ destructiveHint: false }, ["jobId"], { jobId: z.string() })).toBe(false)
    expect(tool({ destructiveHint: false }, ["absent"], {})).toBe(false)
  })
})

describe("a destructive write's first call", () => {
  it("answers its plan and a token, and sends nothing", async () => {
    const { call, sent } = registered()
    const before = Date.now()
    const answer = json(await call({ processInstanceId: "pi-1", engine: "test-a" }))
    const after = Date.now()
    expect(sent).toEqual([])
    expect(answer).toMatchObject({
      status: "planned",
      plan: {
        tool: "engine_delete_process_instance",
        engine: "test-a",
        environment: "test",
        targets: { processInstanceId: "pi-1" },
        requests: [{ method: "DELETE", path: "/process-instance/pi-1" }],
      },
    })
    expect(answer.planToken).toMatch(/^v1\.[\w-]+\.[\w-]+$/)
    // Five minutes from the signing's whole second, which lies between before and after: a second
    // that turned between them put it 13 ms past before's five minutes (main, 2026-12-16).
    const expires = Date.parse(String(answer.expiresAt))
    const lifetime = 5 * 60 * 1000
    expect(expires).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000 + lifetime)
    expect(expires).toBeLessThanOrEqual(Math.floor(after / 1000) * 1000 + lifetime)
  })

  it("refuses as the call would, before any plan: its target's refusal", async () => {
    const { call } = registered()
    const result = await call({ processInstanceId: "pi-1", engine: "nope" })
    expect(result.isError).toBe(true)
    expect(result.content[0].text).toBe("[UNKNOWN_ENGINE] unknown")
  })

  it("leaves no audit line: the plan writes nothing", async () => {
    await registered().call({ processInstanceId: "pi-1" })
    expect(log).not.toHaveBeenCalled()
  })

  it("leaves the line its write would where its target refused it: refused, as alice", async () => {
    const { call, sent } = registered()
    await call({ processInstanceId: "pi-1", engine: "nope" })
    expect(sent).toEqual([])
    expect(stableLines()).toEqual([
      'write engine_delete_process_instance refused ref=N engine="nope" caller="alice" processInstanceId="pi-1"',
    ])
  })

  it("leaves a failed line where its plan failed otherwise, and answers that failure", async () => {
    const recording = recordingModuleServer()
    const tool = cancelTool(() => Promise.resolve({}))
    const requests = () => {
      throw new TypeError("Cannot read properties of undefined")
    }
    createToolRegistrar(recording.server, {})({ ...tool, plan: { ...tool.plan, requests } })
    const result = await runWithMcpRequestInfo({ authUserId: "bob" }, () =>
      recording.tool("engine_delete_process_instance").call({ processInstanceId: "pi-2" }),
    )
    expect(result.content[0].text).toBe("Cannot read properties of undefined")
    expect(stableLines()).toEqual([
      'write engine_delete_process_instance failed ref=N engine="prod-a" caller="bob" processInstanceId="pi-2"',
    ])
  })

  it("leaves the line refused of a bulk write too, naming its ids", async () => {
    const recording = recordingModuleServer()
    const sent: string[][] = []
    createToolRegistrar(
      recording.server,
      {},
    )({
      name: "engine_set_job_retries_batch",
      description: "",
      inputSchema: { jobIds: z.array(z.string()), engine: z.string().optional() },
      annotations: { destructiveHint: false },
      audit: { targets: ["jobIds"], engine: (args) => args.engine, refused: refusedBefore },
      plan: { target: targetOf },
      handler: (_client, args) => {
        sent.push(args.jobIds)
        return Promise.resolve({})
      },
    })
    const result = await runWithMcpRequestInfo({ authUserId: "alice" }, () =>
      recording.tool("engine_set_job_retries_batch").call({ jobIds: ["j-1", "j-2"], engine: "x" }),
    )
    expect(result.content[0].text).toBe("[UNKNOWN_ENGINE] unknown")
    expect(sent).toEqual([])
    expect(stableLines()).toEqual([
      'write engine_set_job_retries_batch refused ref=N engine="x" caller="alice" jobIds=["j-1","j-2"]',
    ])
  })

  it("takes planToken in its strict input, and a tool that does not plan takes none", () => {
    const { recording } = registered()
    const input = recording.tool("engine_delete_process_instance").config.inputSchema as z.ZodType
    expect(input.safeParse({ processInstanceId: "pi-1", planToken: "t" }).success).toBe(true)
    expect(input.safeParse({ processInstanceId: "pi-1", plan: "t" }).success).toBe(false)
    const reads = recordingModuleServer()
    createToolRegistrar(
      reads.server,
      {},
    )({
      name: "read",
      description: "",
      inputSchema: shape,
      annotations: { readOnlyHint: true },
      handler: () => Promise.resolve({}),
    })
    const readInput = reads.tool("read").config.inputSchema as z.ZodType
    expect(readInput.safeParse({ processInstanceId: "pi-1", planToken: "t" }).success).toBe(false)
  })
})

describe("a destructive write's second call", () => {
  it("runs the plan its token confirms, without the token, and its audit line names that call", async () => {
    const { call, sent } = registered()
    const { planToken } = json(await call({ processInstanceId: "pi-1" }))
    const result = await call({ processInstanceId: "pi-1", planToken })
    expect(json(result)).toEqual({ success: true, processInstanceId: "pi-1" })
    expect(sent).toEqual([{ processInstanceId: "pi-1" }])
    expect(stableLines()).toEqual([
      'write engine_delete_process_instance done ref=N engine="prod-a" caller="alice" processInstanceId="pi-1"',
    ])
  })

  // The server spends no token (docs/mcp/operations.md, #942): the same caller sends the same
  // write with it again within its five minutes, each send with its own audit line, none after.
  it("confirms its plan again within its five minutes, each send its own line", async () => {
    const planned = Date.parse("2026-12-12T10:00:00.000Z")
    vi.useFakeTimers({ toFake: ["Date"], now: planned })
    try {
      const { call, sent } = registered()
      const { planToken } = json(await call({ processInstanceId: "pi-1" }))
      await call({ processInstanceId: "pi-1", planToken })
      vi.setSystemTime(planned + 5 * 60 * 1000 - 1)
      const again = await call({ processInstanceId: "pi-1", planToken })
      expect(json(again)).toEqual({ success: true, processInstanceId: "pi-1" })
      vi.setSystemTime(planned + 5 * 60 * 1000)
      const late = await call({ processInstanceId: "pi-1", planToken })
      expect(late.content[0].text).toMatch(/^\[PLAN_TOKEN_EXPIRED\] planToken expired at /)
      expect(sent).toEqual([{ processInstanceId: "pi-1" }, { processInstanceId: "pi-1" }])
      const done = 'done ref=N engine="prod-a" caller="alice" processInstanceId="pi-1"'
      expect(stableLines()).toEqual([
        `write engine_delete_process_instance ${done}`,
        `write engine_delete_process_instance ${done}`,
        expect.stringMatching(/^write engine_delete_process_instance refused ref=N /),
      ])
      const refs = log.mock.calls.map(([line]) => / ref=(\d+) /.exec(String(line))?.[1])
      expect(new Set(refs).size).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it("binds where the call routes, not how: the default engine named or not is one plan", async () => {
    const { call, sent } = registered()
    const { planToken } = json(await call({ processInstanceId: "pi-1" }))
    await call({ processInstanceId: "pi-1", engine: DEFAULT_ENGINE, planToken })
    expect(sent).toHaveLength(1)
  })

  it.each([
    ["other arguments", { skipSubprocesses: true }, "alice", "PLAN_TOKEN_OTHER_PLAN"],
    ["another engine", { engine: "test-a" }, "alice", "PLAN_TOKEN_OTHER_ENGINE"],
    ["another caller", {}, "bob", "PLAN_TOKEN_OTHER_CALLER"],
  ])(
    "refuses a token for %s, sends nothing and audits it refused",
    async (_case, change, caller, code) => {
      const { call, sent } = registered()
      const { planToken } = json(await call({ processInstanceId: "pi-1" }))
      const result = await call({ processInstanceId: "pi-1", ...change, planToken }, caller)
      expect(result.isError).toBe(true)
      expect(result.content[0].text).toMatch(new RegExp(`^\\[${code}\\] planToken `))
      expect(sent).toEqual([])
      expect(stableLines()).toEqual([
        expect.stringMatching(/^write engine_delete_process_instance refused ref=N /),
      ])
    },
  )

  it("refuses a token another signer made (another replica's key): PLAN_TOKEN_FORGED", async () => {
    const { planToken } = json(await registered().call({ processInstanceId: "pi-1" }))
    const { call, sent } = registered()
    const result = await call({ processInstanceId: "pi-1", planToken })
    expect(result.content[0].text).toMatch(/^\[PLAN_TOKEN_FORGED\] /)
    expect(sent).toEqual([])
  })

  it("accepts a token another registrar of the same signer made: the server holds no plan", async () => {
    const plans = createPlanSigner()
    const { planToken } = json(await registered(plans).call({ processInstanceId: "pi-1" }))
    const replica = registered(plans)
    await replica.call({ processInstanceId: "pi-1", planToken })
    expect(replica.sent).toHaveLength(1)
    expect([...plans.tools]).toEqual(["engine_delete_process_instance"])
  })
})

describe("a tool that plans", () => {
  it("declares no outputSchema: a plan is no output of it, so its registration fails", () => {
    const register = createToolRegistrar(recordingModuleServer().server, {})
    expect(() =>
      register({ ...cancelTool(() => Promise.resolve({})), outputSchema: z.object({}) }),
    ).toThrow(/^Tool "engine_delete_process_instance" answers a plan first/)
  })

  it("signs with the boot's signer while the boot registers, whichever registrar it took", () => {
    const boot = createPlanSigner()
    const register = createToolRegistrar(recordingModuleServer().server, {})
    registeringWith(boot, () => register(cancelTool(() => Promise.resolve({}))))
    register({ ...cancelTool(() => Promise.resolve({})), name: "engine_after_the_boot" })
    expect([...boot.tools]).toEqual(["engine_delete_process_instance"])
  })

  it("plans with its targets and no request where it names none, on this process's own key", async () => {
    const recording = recordingModuleServer()
    createToolRegistrar(
      recording.server,
      {},
    )({
      name: "crm_delete_customer",
      description: "",
      inputSchema: { customerId: z.string() },
      annotations: { destructiveHint: true },
      audit: { targets: ["customerId"] },
      handler: () => Promise.resolve({}),
    })
    const answer = json(await recording.tool("crm_delete_customer").call({ customerId: "c-1" }))
    expect(answer.plan).toEqual({
      tool: "crm_delete_customer",
      targets: { customerId: "c-1" },
      requests: [],
    })
  })
})
