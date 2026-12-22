import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { z } from "zod"
import { createToolRegistrar, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { contractRuntimeOf } from "../lib/engine/engine-runtime.js"
import { createEngineRegistry, type EngineRegistry } from "../lib/engine/resolve-engine.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { json, type RawRoute, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import { providerForEntry } from "../providers/index.js"
import { registerTools } from "./index.js"
import { type FakeRoutes, startFakeEngine } from "./test-support/fake-engine.js"

/**
 * `engine_change_variable` (#842 S9) beyond its wire cases (write-cases-variables.ts): on Camunda 7
 * what it cannot write, refused before any write; on a writable cluster over the server's own wire,
 * the instance read running, then one PUT of the variable in its own scope with every digit and
 * the reference the audit line names, and each failure with its audit outcome.
 */

const ALICE = { authUserId: "alice" }
const KEY = "2251799813685249"
const BEYOND_2_53 = "9007199254740993"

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
    const tool = recording.tool("engine_change_variable")
    const valid = (tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>
    const result = await runWithMcpRequestInfo(ALICE, () => tool.call(valid))
    return { isError: result.isError === true, text: result.content[0]?.text ?? "" }
  }
}

const notFound = (message: string) => ({
  status: 404,
  body: { type: "InvalidRequestException", message },
})

/** What a change cannot write on Camunda 7: the engine's answers, and the refusal's words. */
const UNWRITTEN: ReadonlyArray<{
  what: string
  routes: FakeRoutes
  valueJson: string
  text: string
}> = [
  {
    what: "an instance that is not running",
    routes: { "GET /process-instance/pi-1": notFound("No instance pi-1") },
    valueJson: "43",
    text: "Instance pi-1 is not running on engine prod, so Pulse changed nothing.",
  },
  {
    what: "a value the variable's type cannot hold",
    routes: {
      "GET /process-instance/pi-1": { body: { id: "pi-1" } },
      "GET /process-instance/pi-1/variables/amount": { body: { value: 42, type: "Integer" } },
    },
    valueJson: '"many"',
    text: "The new value of amount is not a valid Integer. Pulse changed nothing.",
  },
  {
    what: "a value the type of a variable holding null cannot hold",
    routes: {
      "GET /process-instance/pi-1": { body: { id: "pi-1" } },
      "GET /process-instance/pi-1/variables/amount": { body: { value: null, type: "String" } },
    },
    valueJson: "123",
    text: "The new value of amount is not a valid String. Pulse changed nothing.",
  },
  {
    what: "a variable of a type Pulse changes none of",
    routes: {
      "GET /process-instance/pi-1": { body: { id: "pi-1" } },
      "GET /process-instance/pi-1/variables/amount": { body: { value: "rO0AB", type: "Object" } },
    },
    valueJson: '"x"',
    text: "Pulse does not change variables of type Object. Pulse changed nothing.",
  },
]

describe("engine_change_variable on Camunda 7 refuses what it cannot write, sending no write", () => {
  it.each(UNWRITTEN)("$what", async ({ routes, valueJson, text }) => {
    const engine = await startFakeEngine(routes)
    closers.push(engine.close)
    const entry = { id: "prod", baseUrl: engine.baseUrl }
    const registry = createEngineRegistry([entry], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const result = await served(registry)({
      processInstanceId: "pi-1",
      variableName: "amount",
      valueJson,
    })
    expect(result).toEqual({ isError: true, text: `[rejected] ${text}` })
    expect(engine.requests.every(({ method }) => method === "GET")).toBe(true)
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_change_variable refused ref=\d+ engine="prod" /),
    ])
  })
})

const answer =
  (status: number, body?: unknown): RawRoute =>
  (res) => {
    if (body !== undefined) json(res, status, body)
    else res.writeHead(status).end()
  }

const instance = (state: string) => ({
  processInstanceKey: KEY,
  processDefinitionKey: "2251799813685200",
  processDefinitionId: "order",
  processDefinitionVersion: 2,
  state,
  hasIncident: false,
  startDate: "2026-12-08T09:00:00.000Z",
})

const PUT = `PUT /element-instances/${KEY}/variables`
const CHANGED = {
  "GET /topology": answer(200, { gatewayVersion: "8.9.28" }),
  [`GET /process-instances/${KEY}`]: answer(200, instance("ACTIVE")),
  [PUT]: answer(204),
}

/** A writable cluster `c8` on a server with OAuth over the server's own wire. */
async function cluster(routes: Readonly<Record<string, RawRoute>>) {
  const engine = await startRawEngine(routes)
  closers.push(() => engine.close())
  const registry = createEngineRegistry(
    [{ id: "c8", baseUrl: engine.baseUrl, flavor: "camunda8", readOnly: false }],
    (e) => providerForEntry(e).createClient(e, { type: "none" }),
    { authenticated: true, contractRuntime: contractRuntimeOf },
  )
  const sent = () => engine.seen.map(({ method, path, body }) => `${method} ${path} ${body}`.trim())
  return { sent, call: served(registry) }
}

const auditOf = (outcome: string, reference: string) =>
  `write engine_change_variable ${outcome} ref=${reference} engine="c8" caller="alice" processInstanceId="${KEY}" variableName="ledger"`

const change = (valueJson = BEYOND_2_53) => ({
  processInstanceId: KEY,
  variableName: "ledger",
  valueJson,
  engine: "c8",
})

describe("engine_change_variable on a writable cluster", () => {
  it("reads the instance running, then sets the variable in its own scope, every digit and the audit line's reference", async () => {
    const { call, sent } = await cluster(CHANGED)
    const result = await call(change())
    const ref = /ref=(\d+)/.exec(auditLines()[0] ?? "")?.[1] ?? "none"
    expect(result.isError).toBe(false)
    expect(JSON.parse(result.text)).toEqual({
      success: true,
      processInstanceId: KEY,
      variableName: "ledger",
      operationReference: Number(ref),
    })
    expect(sent()).toEqual([
      "GET /topology",
      `GET /process-instances/${KEY}`,
      `${PUT} {"variables":{"ledger":${BEYOND_2_53}},"local":true,"operationReference":${ref}}`,
    ])
    expect(auditLines()).toEqual([auditOf("done", ref)])
  })

  it.each([
    {
      what: "a 403: forbidden, naming the grant",
      put: answer(403, { title: "FORBIDDEN", detail: "Insufficient permissions" }),
      outcome: "failed",
      text: /^\[forbidden\] .* This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster/,
    },
    {
      what: "a 404 of an instance the search showed running: ended since",
      put: answer(404, { title: "NOT_FOUND", detail: "no such element was found" }),
      outcome: "failed",
      text: /^\[rejected\] Instance \d+ ended before the change reached it, though the cluster's search still showed it running\. Pulse changed nothing\./,
    },
    {
      what: "a 504: may have applied, said once",
      put: answer(504, { title: "DEADLINE_EXCEEDED", detail: "Request timed out" }),
      outcome: "may-have-applied",
      text: /^\[engineFailure\] \[504 DEADLINE_EXCEEDED\] Request timed out \(engine c8\)\. The cluster may have applied the change, so check its state before you try again\.$/,
    },
  ])("fails with $what", async ({ put, outcome, text }) => {
    const { call } = await cluster({ ...CHANGED, [PUT]: put })
    const result = await call(change("43"))
    expect(result.isError).toBe(true)
    expect(result.text).toMatch(text)
    expect(result.text.match(/may have applied/g)?.length ?? 0).toBeLessThanOrEqual(1)
    expect(auditLines()).toEqual([expect.stringMatching(auditOf(outcome, "\\d+"))])
  })

  it.each([
    {
      what: "an instance that ended",
      routes: { [`GET /process-instances/${KEY}`]: answer(200, instance("COMPLETED")) },
      valueJson: "43",
      sent: ["GET /topology", `GET /process-instances/${KEY}`],
      text: `[rejected] Instance ${KEY} is not running on this cluster, so Pulse changed nothing.`,
    },
    {
      what: "a value that is no JSON",
      routes: {},
      valueJson: "many",
      sent: [],
      text: "[rejected] The new value of ledger is not valid JSON, so Pulse changed nothing.",
    },
  ])("refuses $what before any write, as refused", async ({ routes, valueJson, ...expected }) => {
    const { call, sent } = await cluster({ ...CHANGED, ...routes })
    expect(await call(change(valueJson))).toEqual({ isError: true, text: expected.text })
    expect(sent()).toEqual(expected.sent)
    expect(auditLines()).toEqual([expect.stringMatching(auditOf("refused", "\\d+"))])
  })

  it("refuses a Camunda 7 instance's id before anything is sent, as refused", async () => {
    const { call, sent } = await cluster(CHANGED)
    const result = await call({ ...change(), processInstanceId: "pi-1" })
    expect(result.text).toMatch(/^\[INVALID_SELECTION\] processInstanceId "pi-1" is no instance/)
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([expect.stringMatching(/^write engine_change_variable refused /)])
  })
})
