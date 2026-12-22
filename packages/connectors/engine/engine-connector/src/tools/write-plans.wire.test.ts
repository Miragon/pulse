import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  needsPlan,
  PLAN_TOKEN,
  type PlannedRequest,
  runWithMcpRequestInfo,
} from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { createPlugin } from "../plugin.js"
import { providerForEntry } from "../providers/index.js"
import { registerTools } from "./index.js"
import {
  callTool,
  captureTools,
  type FakeEngine,
  registryFor,
  startFakeEngine,
} from "./test-support/fake-engine.js"
import { RUNTIME_WRITE_CASES } from "./test-support/write-cases.js"
import { OPERATIONS_WRITE_CASES } from "./test-support/write-cases-operations.js"
import { CANCEL_WRITE_CASES } from "./test-support/write-cases-cancels.js"

/**
 * Plan-then-confirm on the engine module's writes (W7 (c) of #842): which tools answer a plan
 * first, by widget-shell's rule read from each registration; that each plan names exactly the
 * requests its write then sends, on the recording fake; and, through the plugin, that the plan
 * sends nothing, names the engine and its environment, refuses as its write would, and that only
 * the call with its token reaches the engine.
 */

const tools = captureTools((register) => registerTools(register, { allowDeployments: true }))
const PLANNING = [...tools.values()].filter((config) => needsPlan(config as never))

const engines: FakeEngine[] = []
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

async function engineWith(routes?: Parameters<typeof startFakeEngine>[0]) {
  const engine = await startFakeEngine(routes)
  engines.push(engine)
  return engine
}

describe("the engine writes that plan first", () => {
  it("are the destructive ones, the bulk ones among them (admin's), and a message to all", () => {
    expect(PLANNING.map(({ name }) => name).sort()).toEqual([
      "engine_cancel_process_instance",
      "engine_complete_external_task",
      "engine_correlate_message",
      "engine_create_deployment",
      "engine_delete_process_instance",
      "engine_fetch_and_lock",
      "engine_handle_external_task_failure",
      "engine_migrate_process_instances_async",
      "engine_modify_process_instance",
      "engine_set_job_retries_batch",
      "engine_throw_signal",
    ])
    const some = PLANNING.filter(({ annotations }) => annotations?.destructiveHint !== true)
    expect(some.map(({ name }) => name)).toEqual(["engine_correlate_message"])
  })

  it.each(PLANNING.map(({ name, plan }) => [name, plan] as const))(
    "%s names the requests its plan shows",
    (_name, plan) => {
      expect(plan?.requests).toBeTypeOf("function")
    },
  )
})

const PLANNED_CASES = [
  ...RUNTIME_WRITE_CASES,
  ...OPERATIONS_WRITE_CASES,
  ...CANCEL_WRITE_CASES,
].filter(({ toolName }) => PLANNING.some(({ name }) => name === toolName))

describe.each(PLANNED_CASES)("$toolName's plan", (writeCase) => {
  it(`names the requests its write sends: ${writeCase.title}`, async () => {
    const engine = await engineWith(writeCase.routes)
    const config = tools.get(writeCase.toolName)!
    const args = z.strictObject(config.inputSchema ?? {}).parse(writeCase.args)
    const planned = config.plan?.requests?.(args, registryFor(engine)) ?? []
    await callTool(config, registryFor(engine), writeCase.args)
    const sent = engine.requests.map(({ method, path, query }) => ({
      method,
      path,
      ...(Object.keys(query).length > 0 ? { query } : {}),
    }))
    expect(sent).toEqual(planned satisfies readonly PlannedRequest[])
  })
})

it("covers every write that plans with a case (the guard is not vacuous)", () => {
  const covered = new Set(PLANNED_CASES.map(({ toolName }) => toolName))
  expect(PLANNING.filter(({ name }) => !covered.has(name))).toEqual([])
})

describe("a plan through the engine module", () => {
  /**
   * The admin surface over two writable engines, `prod-a` (environment prod, the default) and
   * `test-a`, and a read-only one.
   */
  async function admin() {
    const [prod, test, archive] = [await engineWith(), await engineWith(), await engineWith()]
    const entries = [
      { id: "prod-a", baseUrl: prod.baseUrl, environment: "prod" },
      { id: "test-a", baseUrl: test.baseUrl },
      { id: "archive", baseUrl: archive.baseUrl, readOnly: true },
    ]
    const registry = createEngineRegistry(
      entries,
      (e) => providerForEntry(e).createClient(e, { type: "none" }),
      { defaultEngineId: "prod-a" },
    )
    const recording = recordingModuleServer()
    createPlugin({ engines: entries, toolset: "admin" }, registry).register(recording.server)
    const planning = [...recording.tools.values()].filter(({ config }) =>
      Object.hasOwn((config.inputSchema as z.ZodObject).shape, PLAN_TOKEN),
    )
    const callOf = (tool: string) => async (args: Record<string, unknown>) => {
      const result = await runWithMcpRequestInfo({ authUserId: "alice" }, () =>
        recording.tool(tool).call(args),
      )
      return { ...result, planToken: result.structuredContent?.planToken as string }
    }
    const call = callOf("engine_delete_process_instance")
    const sent = () => [prod, test, archive].flatMap(({ requests }) => requests)
    return { prod, call, correlate: callOf("engine_correlate_message"), sent, planning }
  }

  it("sends nothing, names the engine, its environment and the request, and takes its token", async () => {
    const { prod, call, sent, planning } = await admin()
    const plan = await call({ processInstanceId: "pi-1" })
    expect(sent()).toEqual([])
    expect(plan.structuredContent).toMatchObject({
      status: "planned",
      plan: {
        tool: "engine_delete_process_instance",
        engine: "prod-a",
        environment: "prod",
        targets: { processInstanceId: "pi-1" },
        requests: [{ method: "DELETE", path: "/process-instance/pi-1" }],
      },
    })
    // The default engine named or not is the one plan: the token binds where the call routes.
    const done = await call({
      processInstanceId: "pi-1",
      engine: "prod-a",
      planToken: plan.planToken,
    })
    expect(done.structuredContent).toEqual({ success: true, processInstanceId: "pi-1" })
    expect(prod.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "DELETE /process-instance/pi-1",
    ])
    expect(planning).toHaveLength(10)
  })

  it("plans a message to every match, naming its reach, and correlates it with one at once", async () => {
    const { prod, correlate, sent } = await admin()
    const all = { messageName: "Paid", businessKey: "bk-1", all: true }
    const plan = await correlate(all)
    expect(sent()).toEqual([])
    expect(plan.structuredContent).toMatchObject({
      status: "planned",
      plan: {
        tool: "engine_correlate_message",
        engine: "prod-a",
        targets: { messageName: "Paid", all: true },
        reach: "every match of the given businessKey",
        requests: [{ method: "POST", path: "/message" }],
      },
    })
    const { planToken } = plan
    const others = [
      { messageName: "Paid", businessKey: "bk-1" },
      { messageName: "Paid", businessKey: "bk-1", all: false },
      { messageName: "Paid", all: true },
    ]
    for (const other of others) {
      const refused = await correlate({ ...other, planToken })
      expect(refused.content[0].text).toMatch(/^\[PLAN_TOKEN_OTHER_PLAN\] /)
    }
    expect(sent()).toEqual([])
    await correlate({ ...all, planToken })
    await correlate(others[0])
    expect(prod.requests.map(({ body }) => (body as { all?: boolean }).all)).toEqual([
      true,
      undefined,
    ])
  })

  it.each([
    [
      { correlationKeys: {}, processVariables: {} },
      "every match on the engine: no processInstanceId, businessKey or correlationKeys narrows it",
    ],
    [
      { correlationKeys: { order: { value: "4711" } }, processInstanceId: "pi-1" },
      "every match of the given processInstanceId, correlationKeys",
    ],
    [
      { businessKey: "bk-1", processVariables: { paid: { value: true } } },
      "every match of the given businessKey; it sets variables on each",
    ],
  ])(
    "says of a message to every match with %j what it reaches, without a value",
    async (args, reach) => {
      const { correlate } = await admin()
      const plan = await correlate({ messageName: "Paid", all: true, ...args })
      expect(plan.structuredContent).toMatchObject({ plan: { reach } })
      expect(JSON.stringify(plan.structuredContent)).not.toMatch(/4711|bk-1/)
    },
  )

  it("refuses the token on another engine, with the same arguments: PLAN_TOKEN_OTHER_ENGINE", async () => {
    const { call, sent } = await admin()
    const { planToken } = await call({ processInstanceId: "pi-1" })
    const elsewhere = await call({ processInstanceId: "pi-1", engine: "test-a", planToken })
    expect(elsewhere.content[0].text).toBe(
      '[PLAN_TOKEN_OTHER_ENGINE] planToken confirms a plan for engine "prod-a", and this call ' +
        'goes to "test-a". Call again without planToken for a new plan.',
    )
    expect(sent()).toEqual([])
  })

  it("refuses a read-only engine as its write would, before any plan: ENGINE_READ_ONLY", async () => {
    const { call, sent } = await admin()
    // The enum offers the read-only engine, so a model naming it hears why.
    const result = await call({ processInstanceId: "pi-1", engine: "archive" })
    expect(result.content[0].text).toMatch(/^\[ENGINE_READ_ONLY\] /)
    expect(result.structuredContent).toBeUndefined()
    expect(sent()).toEqual([])
  })
})
