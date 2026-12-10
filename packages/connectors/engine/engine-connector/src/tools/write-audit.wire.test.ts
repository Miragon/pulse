import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { z } from "zod"
import { createServer } from "node:net"
import {
  createToolRegistrar,
  type McpRequestInfo,
  runWithMcpRequestInfo,
} from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { FakeEngine as ContractEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { createEngineRegistry, type EngineRegistry } from "../lib/engine/resolve-engine.js"
import { type EngineToolRegistrar, withServedEngines } from "../lib/engine/served-engines.js"
import { reset, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import type { EngineAuth } from "../engine-provider.js"
import { providerForEntry } from "../providers/index.js"
import { ENGINE_WIDGET_ACTIONS } from "../tool-names.js"
import { registerTools } from "./index.js"
import { captureTools, registryFor, startFakeEngine } from "./test-support/fake-engine.js"
import { RUNTIME_WRITE_CASES } from "./test-support/write-cases.js"
import { OPERATIONS_WRITE_CASES } from "./test-support/write-cases-operations.js"
import { INCIDENT_WRITE_CASES } from "./test-support/write-cases-incidents.js"
import { TASK_WRITE_CASES } from "./test-support/write-cases-tasks.js"

/**
 * The write audit line (S3 of #842) of every engine write, through the registrar and the
 * call-time net: once per call with the engine, the caller, the ids its tool names and the
 * outcome, never a value; none for a read.
 */

const tools = captureTools((register) => registerTools(register, { allowDeployments: true }))
const CASES = [
  ...RUNTIME_WRITE_CASES,
  ...TASK_WRITE_CASES,
  ...OPERATIONS_WRITE_CASES,
  ...INCIDENT_WRITE_CASES,
]
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.c2VjcmV0.c2lnbmF0dXJl"
const ALICE = { authUserId: "alice", authorization: `Bearer ${TOKEN}` }

/** Each write tool and the arguments its audit line names: a new write names its own here. */
const TARGETS: Record<string, readonly string[]> = {
  engine_claim_task: ["taskId"],
  engine_complete_external_task: ["externalTaskId"],
  engine_complete_task: ["taskId"],
  engine_correlate_message: ["processInstanceId"],
  engine_create_deployment: [],
  engine_delete_process_instance: ["processInstanceId"],
  engine_cancel_process_instance: ["processInstanceId"],
  engine_fetch_and_lock: [],
  engine_handle_external_task_failure: ["externalTaskId"],
  engine_migrate_process_instances_async: [
    "sourceProcessDefinitionId",
    "targetProcessDefinitionId",
    "processInstanceIds",
  ],
  engine_modify_process_instance: ["processInstanceId"],
  engine_resolve_incident: ["incidentId"],
  engine_retry_incident: ["incidentId"],
  engine_set_external_task_retries: ["externalTaskId"],
  engine_set_job_retries: ["jobId"],
  engine_set_job_retries_batch: ["jobIds"],
  engine_set_process_instance_suspension: ["processInstanceId"],
  engine_set_process_instance_variable: ["processInstanceId"],
  engine_change_variable: ["processInstanceId"],
  engine_set_task_assignee: ["taskId"],
  engine_start_process_instance: ["processDefinitionKey"],
  engine_throw_signal: [],
  engine_unclaim_task: ["taskId"],
}

let log: MockInstance<(line: string) => void>
const closers: (() => Promise<void>)[] = []

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(closers.splice(0).map((close) => close()))
})

const auditLines = () =>
  log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))

/**
 * The engine module's tools (and `more`) over `registry`, as the plugin registers them; a call of
 * a write that answers its plan first sends its token back, as a confirmed view's write does.
 */
function served(
  registry: EngineRegistry,
  more?: (register: EngineToolRegistrar) => void,
  info: McpRequestInfo = ALICE,
) {
  const recording = recordingModuleServer()
  const register = withServedEngines(createToolRegistrar(recording.server, registry), registry)
  registerTools(register, { allowDeployments: true })
  more?.(register)
  return async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    // Validated as the SDK validates a call's arguments before the registrar's callback runs.
    const valid = (tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>
    const answer = await runWithMcpRequestInfo(info, () => tool.call(valid))
    const { status, planToken } = answer.structuredContent ?? {}
    if (status !== "planned") return answer
    expect(auditLines()).toEqual([])
    return runWithMcpRequestInfo(info, () => tool.call({ ...valid, planToken }))
  }
}

async function fakeEngine(routes?: Parameters<typeof startFakeEngine>[0]) {
  const engine = await startFakeEngine(routes)
  closers.push(engine.close)
  return engine
}

/** A shape's field is an id: a string, or a list of strings, optional or not. */
function isId(schema: z.ZodType): boolean {
  const def = schema.def as { type: string; innerType?: z.ZodType; element?: z.ZodType }
  if (def.type === "optional" && def.innerType) return isId(def.innerType)
  if (def.type === "array" && def.element) return def.element.def.type === "string"
  return def.type === "string"
}

describe("what each engine write's audit line names", () => {
  const configs = [...tools.values()]
  const writes = configs.filter((config) => config.annotations?.readOnlyHint !== true)

  it("names the ids of each write tool by its own declaration, and only ids", () => {
    expect(Object.fromEntries(writes.map((c) => [c.name, c.audit?.targets ?? []]))).toEqual(TARGETS)
    for (const { name, inputSchema = {}, audit } of writes) {
      for (const target of audit?.targets ?? []) {
        expect(isId(inputSchema[target]), `${name} ${target}`).toBe(true)
      }
    }
    expect(configs.filter((c) => c.annotations?.readOnlyHint === true && c.audit)).toEqual([])
  })

  it("covers the cockpit's writes, which call the same tools", () => {
    for (const action of ENGINE_WIDGET_ACTIONS) expect(Object.keys(TARGETS)).toContain(action)
  })
})

describe.each(CASES)("$toolName leaves one audit line", (writeCase) => {
  it(`${writeCase.title}`, async () => {
    const call = served(registryFor(await fakeEngine(writeCase.routes)))
    const result = await call(writeCase.toolName, writeCase.args)
    expect(result.isError).toBeUndefined()
    const named = TARGETS[writeCase.toolName].flatMap((target) => {
      const value = writeCase.args[target]
      return value === undefined ? [] : [`${target}=${JSON.stringify(value)}`]
    })
    expect(auditLines()).toEqual([
      [`write ${writeCase.toolName} done ref=N engine="fake" caller="alice"`, ...named].join(" "),
    ])
  })
})

describe("the outcome an engine write's audit line names", () => {
  it("logs no read", async () => {
    const call = served(registryFor(await fakeEngine()))
    await call("engine_list_incidents", {})
    await call("engine_get_activity_instance_tree", { processInstanceId: "pi-1" })
    expect(auditLines()).toEqual([])
  })

  it("logs a write refused before anything was sent as refused, naming its engine", async () => {
    const writable = await fakeEngine()
    const readOnly = await fakeEngine()
    // The default routes to the read-only engine; naming it, as its enum offers, is refused alike.
    const registryOf = (defaultEngineId?: string) =>
      createEngineRegistry(
        [
          { id: "prod-a", baseUrl: writable.baseUrl },
          { id: "archive", baseUrl: readOnly.baseUrl, readOnly: true },
        ],
        (e) => providerForEntry(e).createClient(e, { type: "none" }),
        {
          refused: [{ id: "old", dialect: "c7", reason: "auth.tokenEnv is missing." }],
          defaultEngineId,
        },
      )
    const toArchive = served(registryOf("archive"))
    const results = [
      await toArchive("engine_resolve_incident", { incidentId: "inc-1" }),
      await toArchive("engine_resolve_incident", { incidentId: "inc-1", engine: "old" }),
      await served(registryOf())("engine_resolve_incident", { incidentId: "inc-1" }),
    ]
    expect(results.map((result) => result.isError)).toEqual([true, true, true])
    expect([...writable.requests, ...readOnly.requests]).toEqual([])
    expect(auditLines()).toEqual(
      ['engine="archive"', 'engine="old"', "engine=-"].map(
        (engine) =>
          `write engine_resolve_incident refused ref=N ${engine} caller="alice" incidentId="inc-1"`,
      ),
    )
  })

  it("logs a write the engine refused as failed", async () => {
    const engine = await fakeEngine({
      "DELETE /incident/inc-1": { status: 404, body: { message: "Incident not found" } },
    })
    await served(registryFor(engine))("engine_resolve_incident", { incidentId: "inc-1" })
    expect(auditLines()).toEqual([
      'write engine_resolve_incident failed ref=N engine="fake" caller="alice" incidentId="inc-1"',
    ])
  })

  it("logs a write whose connection dropped after it left as may-have-applied", async () => {
    const engine = await startRawEngine({ "PUT /job/job-1/retries": reset })
    closers.push(() => engine.close())
    const registry = createEngineRegistry([{ id: "prod-a", baseUrl: engine.baseUrl }], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const result = await served(registry)("engine_set_job_retries", { jobId: "job-1", retries: 1 })
    expect(result.content[0].text).toMatch(/may still have been applied/)
    expect(auditLines()).toEqual([
      'write engine_set_job_retries may-have-applied ref=N engine="prod-a" caller="alice" jobId="job-1"',
    ])
  })

  it("masks the caller's own credential in an id, as written and as a URL writes it", async () => {
    const call = served(registryFor(await fakeEngine()))
    await call("engine_resolve_incident", { incidentId: `inc-1 ${TOKEN}` })
    await call("engine_resolve_incident", { incidentId: encodeURIComponent(`Bearer ${TOKEN}`) })
    expect(auditLines()).toEqual(
      ['"inc-1 ***"', '"***"'].map(
        (id) =>
          `write engine_resolve_incident done ref=N engine="fake" caller="alice" incidentId=${id}`,
      ),
    )
  })

  it("logs a write refused on a read-only cluster as refused, naming the cluster", async () => {
    const writable = await fakeEngine({
      "GET /incident/inc-1": {
        body: { id: "inc-1", incidentType: "failedJob", configuration: "job-1" },
      },
    })
    const registry = createEngineRegistry(
      [
        { id: "prod-a", baseUrl: writable.baseUrl },
        { id: "cluster", baseUrl: "https://c8.example/v2", flavor: "camunda8" },
      ],
      (e) => providerForEntry(e).createClient(e, { type: "none" }),
      {
        contractRuntime: () => () => new ContractEngine(FakeWorld.seed().state),
        defaultEngineId: "cluster",
      },
    )
    const call = served(registry)
    // A cluster's profile is read-only, so the enum leaves it out: only the default reaches it.
    await call("engine_retry_incident", { incidentId: "2251799813685251" })
    await call("engine_retry_incident", { incidentId: "inc-1", engine: "prod-a" })
    expect(writable.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /incident/inc-1",
      "PUT /job/job-1/retries",
    ])
    expect(auditLines()).toEqual([
      'write engine_retry_incident refused ref=N engine="cluster" caller="alice" incidentId="2251799813685251"',
      'write engine_retry_incident done ref=N engine="prod-a" caller="alice" incidentId="inc-1"',
    ])
  })
})

describe("the credential an engine write's audit line masks", () => {
  /** A caller without the server's OAuth, whose header names the id it writes to. */
  const CHOSEN = { authorization: "Bearer inc-4711" }

  /** One engine, prod-a, on `engine` with `auth`. */
  const registryOf = (engine: { baseUrl: string }, auth: EngineAuth) =>
    createEngineRegistry([{ id: "prod-a", baseUrl: engine.baseUrl, auth }], (e) =>
      providerForEntry(e).createClient(e, e.auth ?? { type: "none" }),
    )

  it("masks no header the server did not verify and no engine received", async () => {
    const engine = await fakeEngine()
    const call = served(registryOf(engine, { type: "none" }), undefined, CHOSEN)
    const result = await call("engine_resolve_incident", { incidentId: "inc-4711" })
    expect(result.isError).toBeUndefined()
    expect(engine.requests).toHaveLength(1)
    expect(auditLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="prod-a" caller=- incidentId="inc-4711"',
    ])
  })

  it("masks the token a passthrough engine received, also without the server's OAuth", async () => {
    const engine = await fakeEngine()
    const call = served(registryOf(engine, { type: "passthrough" }), undefined, CHOSEN)
    await call("engine_resolve_incident", { incidentId: "inc-4711" })
    expect(auditLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="prod-a" caller=- incidentId="***"',
    ])
  })
})

describe("an engine write that reached no engine", () => {
  /** A loopback port nothing listens on. */
  async function closedPort(): Promise<number> {
    const server = createServer()
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as { port: number }
    await new Promise((resolve) => server.close(resolve))
    return port
  }

  it("logs failed, never refused: Pulse refused nothing", async () => {
    const baseUrl = `http://127.0.0.1:${String(await closedPort())}/engine-rest`
    const registry = createEngineRegistry([{ id: "prod-a", baseUrl }], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const result = await served(registry)("engine_resolve_incident", { incidentId: "inc-1" })
    expect(result.content[0].text).toMatch(/engine prod-a unreachable/)
    expect(auditLines()).toEqual([
      'write engine_resolve_incident failed ref=N engine="prod-a" caller="alice" incidentId="inc-1"',
    ])
  })
})
