import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import { createToolRegistrar, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { FakeEngine as ContractEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { contractRuntimeOf } from "../lib/engine/engine-runtime.js"
import { createOwnerCache, engineClientKey } from "../lib/engine/per-engine.js"
import { createEngineRegistry, type EngineRegistry } from "../lib/engine/resolve-engine.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { json, type RawRoute, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import type { EngineEntry } from "../engine-provider.js"
import { providerForEntry } from "../providers/index.js"
import { registerTools } from "./index.js"
import {
  callTool,
  captureTools,
  type FakeRoutes,
  startFakeEngine,
} from "./test-support/fake-engine.js"

/**
 * `engine_retry_incident` (#842 S5) beyond its wire cases (write-cases-incidents.ts): on Camunda 7
 * what a retry cannot clear, refused before any write; on a writable cluster over the server's
 * own wire, c8-core's three requests with the reference the audit line names, the floors of the
 * engine it wrote to dropped on either dialect, and each failure with its audit outcome.
 */

const ALICE = { authUserId: "alice" }
const KEY = "2251799813685251"
const JOB = "2251799813685260"

let log: MockInstance<(line: string) => void>
const closers: (() => Promise<void>)[] = []

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(closers.splice(0).map((close) => close()))
})

const auditLines = () => log.mock.calls.map(([line]) => String(line))

/** The engine module's tools over `registry` as the plugin registers them, called as alice. */
function served(registry: EngineRegistry) {
  const recording = recordingModuleServer()
  registerTools(withServedEngines(createToolRegistrar(recording.server, registry), registry))
  return async (args: Record<string, unknown>) => {
    const tool = recording.tool("engine_retry_incident")
    const valid = (tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>
    const result = await runWithMcpRequestInfo(ALICE, () => tool.call(valid))
    return { isError: result.isError === true, text: result.content[0]?.text ?? "" }
  }
}

async function camunda7(routes: FakeRoutes) {
  const engine = await startFakeEngine(routes)
  closers.push(engine.close)
  const entry = { id: "prod", baseUrl: engine.baseUrl }
  const registry = createEngineRegistry([entry], (e) =>
    providerForEntry(e).createClient(e, { type: "none" }),
  )
  return { engine, registry }
}

const notFound = (message: string) => ({
  status: 404,
  body: { type: "InvalidRequestException", message },
})

/** What a retry cannot clear on Camunda 7: the engine's answers, and the refusal's words. */
const UNRETRIED: ReadonlyArray<{ what: string; routes: FakeRoutes; text: string }> = [
  {
    what: "a custom incident, pointing to its resolution",
    routes: { "GET /incident/inc-9": { body: { id: "inc-9", incidentType: "myType" } } },
    text: "Incident inc-9 is a custom incident (myType), which no retry clears, so Pulse retried nothing. Fix its cause, then resolve it with engine_resolve_incident.",
  },
  {
    what: "an incident no longer open",
    routes: { "GET /incident/inc-9": notFound("No incident inc-9") },
    text: "Incident inc-9 is not open on engine prod, so Pulse retried nothing.",
  },
  {
    what: "a copy whose root cause is no longer open",
    routes: {
      "GET /incident/inc-9": { body: { id: "inc-9", rootCauseIncidentId: "root-1" } },
      "GET /incident/root-1": notFound("No incident root-1"),
    },
    text: "Incident inc-9 stands for incident root-1 of a called instance, which is no longer open, so Pulse retried nothing.",
  },
  {
    what: "a failed job's incident that names no job",
    routes: { "GET /incident/inc-9": { body: { id: "inc-9", incidentType: "failedJob" } } },
    text: "Incident inc-9 (failedJob) names no job or external task, so Pulse retried nothing.",
  },
]

describe("engine_retry_incident on Camunda 7 refuses what a retry cannot clear, sending no write", () => {
  it.each(UNRETRIED)("$what", async ({ routes, text }) => {
    const { engine, registry } = await camunda7(routes)
    const result = await served(registry)({ incidentId: "inc-9" })
    expect(result).toEqual({ isError: true, text: `[rejected] ${text}` })
    expect(engine.requests.every(({ method }) => method === "GET")).toBe(true)
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_retry_incident refused ref=\d+ engine="prod" /),
    ])
  })
})

/**
 * A job or external task the engine dropped between the incident's read and the write: the C7
 * adapter's port calls it gone, a `rejected` failure (`rest-engine-writer.ts`), and so does the
 * tool; the write left, so its audit line says `failed`.
 */
describe("engine_retry_incident on Camunda 7 when the incident's job is gone before the write", () => {
  it.each([
    {
      what: "a job",
      incident: { incidentType: "failedJob", configuration: "job-1" },
      write: "PUT /job/job-1/retries",
      text: "The job job-1 of incident inc-9 is no longer on engine prod, so Pulse retried nothing.",
    },
    {
      what: "an external task",
      incident: { incidentType: "failedExternalTask", configuration: "task-1" },
      write: "PUT /external-task/task-1/retries",
      text: "The external task task-1 of incident inc-9 is no longer on engine prod, so Pulse retried nothing.",
    },
  ])(
    "is rejected for $what, as the C7 adapter's port says gone",
    async ({ incident, write, text }) => {
      const { engine, registry } = await camunda7({
        "GET /incident/inc-9": { body: { id: "inc-9", ...incident } },
        [write]: notFound("No such resource"),
      })
      const result = await served(registry)({ incidentId: "inc-9" })
      expect(result).toEqual({ isError: true, text: `[rejected] ${text}` })
      expect(engine.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
        "GET /incident/inc-9",
        write,
      ])
      expect(auditLines()).toEqual([
        expect.stringMatching(/^write engine_retry_incident failed ref=\d+ engine="prod" /),
      ])
    },
  )
})

/** An open incident of the cluster at its charge, of `type`, its job `JOB`. */
const clusterIncident = (state = "ACTIVE", errorType = "JOB_NO_RETRIES") => ({
  incidentKey: KEY,
  processInstanceKey: "2251799813685249",
  processDefinitionKey: "2251799813685200",
  processDefinitionId: "order",
  elementId: "Charge",
  errorType,
  state,
  creationTime: "2026-12-08T09:00:00.000Z",
  jobKey: JOB,
})

const answer =
  (status: number, body?: unknown): RawRoute =>
  (res) => {
    if (body !== undefined) json(res, status, body)
    else res.writeHead(status).end()
  }

const OPEN = { [`GET /incidents/${KEY}`]: answer(200, clusterIncident()) }
const RETRIED = {
  "GET /topology": answer(200, { gatewayVersion: "8.10.9" }),
  ...OPEN,
  [`PATCH /jobs/${JOB}`]: answer(204),
  [`POST /incidents/${KEY}/resolution`]: answer(204),
}

/** A writable cluster `c8` on a server with OAuth over the server's own wire, `c7` beside it. */
async function cluster(
  routes: Readonly<Record<string, RawRoute>>,
  entry: Partial<EngineEntry> = {},
) {
  const engine = await startRawEngine(routes)
  closers.push(() => engine.close())
  const camunda7 = await startFakeEngine({
    "GET /incident/inc-1": { body: { id: "inc-1", incidentType: "failedJob", configuration: "j" } },
  })
  closers.push(camunda7.close)
  const registry = createEngineRegistry(
    [
      { id: "c8", baseUrl: engine.baseUrl, flavor: "camunda8", readOnly: false, ...entry },
      { id: "c7", baseUrl: camunda7.baseUrl },
    ],
    (e) => providerForEntry(e).createClient(e, { type: "none" }),
    { authenticated: true, contractRuntime: contractRuntimeOf },
  )
  const sent = () => engine.seen.map(({ method, path, body }) => `${method} ${path} ${body}`.trim())
  return { registry, sent, call: served(registry) }
}

const auditOf = (outcome: string, reference: string) =>
  `write engine_retry_incident ${outcome} ref=${reference} engine="c8" caller="alice" incidentId="${KEY}"`

describe("engine_retry_incident on a writable cluster", () => {
  it("sets the job's retries to 1, then resolves the incident, with the reference its audit line names", async () => {
    const { call, sent } = await cluster(RETRIED)
    const result = await call({ incidentId: KEY, engine: "c8" })
    const ref = /ref=(\d+)/.exec(auditLines()[0] ?? "")?.[1] ?? "none"
    expect(result.isError).toBe(false)
    expect(JSON.parse(result.text)).toEqual({
      success: true,
      incidentId: KEY,
      retries: 1,
      operationReference: Number(ref),
    })
    expect(sent()).toEqual([
      "GET /topology",
      `GET /incidents/${KEY}`,
      `PATCH /jobs/${JOB} {"changeset":{"retries":1},"operationReference":${ref}}`,
      `POST /incidents/${KEY}/resolution {"operationReference":${ref}}`,
    ])
    expect(auditLines()).toEqual([auditOf("done", ref)])
  })

  it("drops the floors of the engine it wrote to for every caller, on either dialect", async () => {
    const { registry, call } = await cluster(RETRIED)
    const floor = createOwnerCache<number>({
      maxEntries: 4,
      maxCallers: 1,
      shared: true,
      dropOnWrite: true,
    })
    const c8 = registry.backends.get("c8")
    const c7 = registry.backends.get("c7")
    if (c8 === undefined || c7?.dialect !== "c7") throw new Error("no such engines")
    const reads = { c8: 0, c7: 0 }
    const counts = async () => {
      await floor(c8, "n", () => Promise.resolve(++reads.c8))
      await floor(engineClientKey(c7.client), "n", () => Promise.resolve(++reads.c7))
      return { ...reads }
    }
    expect(await counts()).toEqual({ c8: 1, c7: 1 })
    await call({ incidentId: KEY, engine: "c8" })
    expect(await counts()).toEqual({ c8: 2, c7: 1 })
    await call({ incidentId: "inc-1", engine: "c7" })
    expect(await counts()).toEqual({ c8: 2, c7: 2 })
  })

  it.each([
    {
      what: "a 403: forbidden, naming the grant, nothing resolved",
      job: answer(403, { title: "FORBIDDEN", detail: "Insufficient permissions" }),
      outcome: "failed",
      text: /^\[forbidden\] .* This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster/,
    },
    {
      what: "a 409: rejected",
      job: answer(409, { title: "INVALID_STATE", detail: "Job is not failed" }),
      outcome: "failed",
      text: /^\[rejected\] \[409 INVALID_STATE\] Job is not failed \(engine c8\)/,
    },
    {
      what: "a 504: may have applied, said once",
      job: answer(504, { title: "DEADLINE_EXCEEDED", detail: "Request timed out" }),
      outcome: "may-have-applied",
      text: /^\[engineFailure\] \[504 DEADLINE_EXCEEDED\] Request timed out \(engine c8\)\. The cluster may have applied the change, so check its state before you try again\.$/,
    },
  ])("fails the job's update with $what", async ({ job, outcome, text }) => {
    const { call, sent } = await cluster({ ...RETRIED, [`PATCH /jobs/${JOB}`]: job })
    const result = await call({ incidentId: KEY, engine: "c8" })
    expect(result.isError).toBe(true)
    expect(result.text).toMatch(text)
    expect(result.text.match(/may have applied/g)?.length ?? 0).toBeLessThanOrEqual(1)
    expect(sent().some((line) => line.includes("/resolution"))).toBe(false)
    expect(auditLines()).toEqual([expect.stringMatching(auditOf(outcome, "\\d+"))])
  })

  it.each([
    {
      what: "an incident no longer open",
      routes: { [`GET /incidents/${KEY}`]: answer(200, clusterIncident("RESOLVED")) },
      text: `[rejected] Incident ${KEY} is not open on this cluster, so Pulse retried nothing.`,
    },
    {
      what: "an incident of no job without retries, pointing to Operate",
      routes: {
        [`GET /incidents/${KEY}`]: answer(200, clusterIncident("ACTIVE", "UNHANDLED_ERROR_EVENT")),
      },
      text: `[rejected] Incident ${KEY} (UNHANDLED_ERROR_EVENT) names no job without retries, so Pulse retried nothing. Fix its cause, then resolve it in Operate.`,
    },
  ])("refuses $what before any write, as refused", async ({ routes, text }) => {
    const { call, sent } = await cluster({ ...RETRIED, ...routes })
    expect(await call({ incidentId: KEY, engine: "c8" })).toEqual({ isError: true, text })
    expect(sent()).toEqual(["GET /topology", `GET /incidents/${KEY}`])
    expect(auditLines()).toEqual([expect.stringMatching(auditOf("refused", "\\d+"))])
  })

  it("refuses a Camunda 7 incident's id before anything is sent, as refused", async () => {
    const { call, sent } = await cluster(RETRIED)
    const result = await call({ incidentId: "inc-1", engine: "c8" })
    expect(result.text).toMatch(
      /^\[INVALID_SELECTION\] incidentId "inc-1" is no incident on engine "c8"/,
    )
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([expect.stringMatching(/^write engine_retry_incident refused /)])
  })
})

describe("engine_retry_incident sends no cluster write without a write of its own", () => {
  const entry = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" as const }
  const noClient = () => ({}) as unknown as Client
  const runtime = () => () => new ContractEngine(FakeWorld.seed().state)

  it("outside the registrar's write, which mints the reference", async () => {
    const registry = createEngineRegistry([{ ...entry, readOnly: false }], noClient, {
      authenticated: true,
      contractRuntime: contractRuntimeOf,
    })
    const tool = captureTools(registerTools).get("engine_retry_incident") ?? expect.fail("no tool")
    await expect(callTool(tool, registry, { incidentId: KEY })).rejects.toThrow(
      'Engine "c8" takes no write on this server: nothing was sent.',
    )
  })

  it("on a cluster whose writes the boot did not build", async () => {
    const registry = createEngineRegistry([{ ...entry, readOnly: false }], noClient, {
      authenticated: true,
      contractRuntime: runtime,
    })
    expect(await served(registry)({ incidentId: KEY })).toEqual({
      isError: true,
      text: 'Engine "c8" takes no write on this server: nothing was sent.',
    })
  })
})
