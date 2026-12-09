import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { z } from "zod"
import { createToolRegistrar, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { FakeEngine as ContractEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import {
  type ContractRuntime,
  createEngineRegistry,
  type EngineRegistry,
} from "../lib/engine/resolve-engine.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { providerForEntry } from "../providers/index.js"
import { registerTools } from "./index.js"
import { type FakeEngine, startFakeEngine } from "./test-support/fake-engine.js"

/**
 * The audit line of a destructive or bulk engine write refused at its plan (S3 and S7 of #842):
 * the plan's target runs the call-time net before anything is sent, and a call it refuses leaves
 * the line a write refused by the same net leaves, `refused` with the engine, the caller, the ids
 * and the reason, on either dialect; a plan that answers leaves none.
 */

const ALICE = { authUserId: "alice", authorization: "Bearer alice-token" }
const REASON = "The order was withdrawn."
const CLUSTER_KEY = "2251799813685250"

let log: MockInstance<(line: string) => void>
const engines: FakeEngine[] = []

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

const auditLines = () =>
  log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))

async function fakeEngine() {
  const engine = await startFakeEngine()
  engines.push(engine)
  return engine
}

/** The first call of each engine tool over `registry`, its args checked by its input, as alice. */
function firstCall(registry: EngineRegistry) {
  const recording = recordingModuleServer()
  registerTools(withServedEngines(createToolRegistrar(recording.server, registry), registry), {
    allowDeployments: true,
  })
  return async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    const valid = (tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>
    const result = await runWithMcpRequestInfo(ALICE, () => tool.call(valid))
    return { text: result.content[0]?.text ?? "", planned: result.structuredContent?.status }
  }
}

describe("a destructive or bulk write on Camunda 7 refused at its plan", () => {
  /** `prod-a` writable, `archive` read-only, `old` a refused profile; `defaultEngineId` routes. */
  async function camunda7(defaultEngineId?: string) {
    const [writable, readOnly] = [await fakeEngine(), await fakeEngine()]
    const registry = createEngineRegistry(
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
    const sent = () => [...writable.requests, ...readOnly.requests]
    return { call: firstCall(registry), sent }
  }

  it.each([
    ["engine_delete_process_instance", { processInstanceId: "pi-1" }, 'processInstanceId="pi-1"'],
    [
      "engine_cancel_process_instance",
      { processInstanceId: "pi-1", reason: REASON },
      `processInstanceId="pi-1" reason="${REASON}"`,
    ],
    [
      "engine_set_job_retries_batch",
      { jobIds: ["job-1", "job-2"], retries: 1 },
      'jobIds=["job-1","job-2"]',
    ],
  ])(
    "%s to a read-only default logs refused, as alice, sending nothing",
    async (name, args, ids) => {
      const { call, sent } = await camunda7("archive")
      const result = await call(name, args)
      expect(result.text).toMatch(/^\[ENGINE_READ_ONLY\] Engine "archive" is read-only/)
      expect(sent()).toEqual([])
      expect(auditLines()).toEqual([
        `write ${name} refused ref=N engine="archive" caller="alice" ${ids}`,
      ])
    },
  )

  it("logs a refused profile and no engine selected as refused, naming what it can", async () => {
    const routed = await camunda7("prod-a")
    const unrouted = await camunda7()
    const args = { processInstanceId: "pi-1" }
    const answers = [
      await routed.call("engine_delete_process_instance", { ...args, engine: "old" }),
      await unrouted.call("engine_delete_process_instance", args),
    ]
    expect(answers.map(({ text }) => text.split("]")[0])).toEqual([
      "[ENGINE_PROFILE_REFUSED",
      "[ENGINE_NOT_SELECTED",
    ])
    expect([...routed.sent(), ...unrouted.sent()]).toEqual([])
    expect(auditLines()).toEqual(
      ['engine="old"', "engine=-"].map(
        (engine) =>
          `write engine_delete_process_instance refused ref=N ${engine} caller="alice" processInstanceId="pi-1"`,
      ),
    )
  })

  it("logs nothing for a plan that answered: only the call with its token writes", async () => {
    const { call, sent } = await camunda7("prod-a")
    const result = await call("engine_delete_process_instance", { processInstanceId: "pi-1" })
    expect(result.planned).toBe("planned")
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([])
  })
})

describe("a destructive or bulk write on a read-only cluster refused at its plan", () => {
  /** A writable Camunda 7 engine beside a cluster whose profile leaves readOnly out, the default. */
  async function beside() {
    const writable = await fakeEngine()
    const runtime = vi.fn<ContractRuntime>(() => new ContractEngine(FakeWorld.seed().state))
    const registry = createEngineRegistry(
      [
        { id: "prod-a", baseUrl: writable.baseUrl },
        { id: "cluster", baseUrl: "https://c8.example/v2", flavor: "camunda8" },
      ],
      (e) => providerForEntry(e).createClient(e, { type: "none" }),
      { authenticated: true, contractRuntime: () => runtime, defaultEngineId: "cluster" },
    )
    return { call: firstCall(registry), sent: () => writable.requests, runtime }
  }

  it("logs the cancel refused read-only, its reason kept, building no runtime", async () => {
    const { call, sent, runtime } = await beside()
    const result = await call("engine_cancel_process_instance", {
      processInstanceId: CLUSTER_KEY,
      reason: REASON,
    })
    expect(result.text).toMatch(/^\[ENGINE_READ_ONLY\] Engine "cluster" is read-only/)
    expect([sent(), runtime.mock.calls]).toEqual([[], []])
    expect(auditLines()).toEqual([
      `write engine_cancel_process_instance refused ref=N engine="cluster" caller="alice" processInstanceId="${CLUSTER_KEY}" reason="${REASON}"`,
    ])
  })

  it("logs a bulk write of Camunda 7 alone refused as another dialect's, naming the cluster", async () => {
    const { call, sent } = await beside()
    const result = await call("engine_set_job_retries_batch", { jobIds: ["1", "2"], retries: 1 })
    expect(result.text).toMatch(/^\[ENGINE_DIALECT_NOT_SERVED\] Engine "cluster" is a Camunda 8/)
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([
      'write engine_set_job_retries_batch refused ref=N engine="cluster" caller="alice" jobIds=["1","2"]',
    ])
  })
})
