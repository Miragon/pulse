import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { z } from "zod"
import {
  createToolRegistrar,
  type PlannedRequest,
  runWithMcpRequestInfo,
} from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { contractRuntimeOf } from "../lib/engine/engine-runtime.js"
import { createEngineRegistry, type EngineRegistry } from "../lib/engine/resolve-engine.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { json, type RawRoute, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import { providerForEntry } from "../providers/index.js"
import { cancelProcessInstanceInput } from "../schemas/index.js"
import { registerTools } from "./index.js"
import {
  type FakeRoutes,
  type RecordedRequest,
  startFakeEngine,
} from "./test-support/fake-engine.js"

/**
 * `engine_cancel_process_instance` (#842 S8) beyond its wire case (write-cases-cancels.ts): on
 * Camunda 7 a called instance refused naming its root and an unknown one, sending no delete; on a
 * writable cluster over the server's own wire, its plan holding exactly the requests it then sends
 * (the version read, the instance read and one cancellation with the reference the audit line
 * names beside the reason), and each refusal and failure with its audit outcome; a blank reason
 * refused by the input before a plan is signed, and by the handler on both dialects all the same.
 */

const ALICE = { authUserId: "alice" }
const KEY = "2251799813685249"
const ROOT = "2251799813685200"
const REASON = "The order was withdrawn."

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

interface Plan {
  readonly tool: string
  readonly engine: string
  readonly targets: Record<string, unknown>
  readonly requests: readonly PlannedRequest[]
}

/**
 * The cancel over `registry` as the plugin registers it, called as alice: its plan, then its
 * write; its args checked by its input as the server checks them, unless `unchecked`.
 */
function served(registry: EngineRegistry, { unchecked = false } = {}) {
  const recording = recordingModuleServer()
  registerTools(withServedEngines(createToolRegistrar(recording.server, registry), registry))
  const tool = recording.tool("engine_cancel_process_instance")
  const call = async (args: Record<string, unknown>) => {
    const valid = unchecked
      ? args
      : ((tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>)
    return runWithMcpRequestInfo(ALICE, () => tool.call(valid))
  }
  return async (args: Record<string, unknown>) => {
    const plan = await call(args)
    const result = await call({ ...args, planToken: plan.structuredContent?.planToken })
    return {
      plan: plan.structuredContent?.plan as Plan | undefined,
      isError: result.isError === true,
      text: result.content[0]?.text ?? "",
    }
  }
}

/** The callers of each instance on a Camunda 7 engine (called id → caller id). */
function callersRoute(callers: Readonly<Record<string, string>>) {
  return ({ query }: RecordedRequest) => {
    const caller = callers[query.subProcessInstance ?? ""]
    return { body: caller === undefined ? [] : [{ id: caller, definitionId: "dispatch:1:d" }] }
  }
}

async function camunda7(routes: FakeRoutes, unchecked = false) {
  const engine = await startFakeEngine(routes)
  closers.push(engine.close)
  const entry = { id: "prod", baseUrl: engine.baseUrl }
  const registry = createEngineRegistry([entry], (e) =>
    providerForEntry(e).createClient(e, { type: "none" }),
  )
  return { engine, call: served(registry, { unchecked }) }
}

describe("engine_cancel_process_instance on Camunda 7", () => {
  it("refuses a called instance, naming its root at the top of the chain, and deletes nothing", async () => {
    const { engine, call } = await camunda7({
      "GET /process-instance": callersRoute({ "pi-3": "pi-2", "pi-2": "pi-1" }),
    })
    const result = await call({ processInstanceId: "pi-3", reason: REASON })
    expect(result).toMatchObject({
      isError: true,
      text: "[rejected] Instance pi-3 was called by root instance pi-1, and this tool cancels a root instance alone, so Pulse cancelled nothing. Cancel root instance pi-1: the instances it called end with it.",
    })
    expect(engine.requests.every(({ method }) => method === "GET")).toBe(true)
    expect(auditLines()).toEqual([
      expect.stringMatching(
        /^write engine_cancel_process_instance refused ref=\d+ engine="prod" caller="alice" processInstanceId="pi-3" reason="The order was withdrawn\."$/,
      ),
    ])
  })

  it("rejects an instance the runtime does not hold: unknown, or ended", async () => {
    const { call } = await camunda7({
      "GET /process-instance": { body: [] },
      "DELETE /process-instance/pi-9": {
        status: 404,
        body: {
          type: "InvalidRequestException",
          message: "Process instance with id pi-9 does not exist",
        },
      },
    })
    const result = await call({ processInstanceId: "pi-9", reason: REASON })
    expect(result).toMatchObject({
      isError: true,
      text: "[rejected] Instance pi-9 is not running on engine prod, so Pulse cancelled nothing.",
    })
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_cancel_process_instance failed /),
    ])
  })
})

const answer =
  (status: number, body?: unknown): RawRoute =>
  (res) => {
    if (body !== undefined) json(res, status, body)
    else res.writeHead(status).end()
  }

const instance = (extra: object = {}) => ({
  processInstanceKey: KEY,
  processDefinitionKey: "2251799813685100",
  processDefinitionId: "order",
  processDefinitionVersion: 2,
  state: "ACTIVE",
  hasIncident: true,
  startDate: "2026-12-08T09:00:00.000Z",
  rootProcessInstanceKey: KEY,
  ...extra,
})

const POST = `POST /process-instances/${KEY}/cancellation`
const CANCELLED = {
  "GET /topology": answer(200, { gatewayVersion: "8.9.28" }),
  [`GET /process-instances/${KEY}`]: answer(200, instance()),
  [POST]: answer(204),
}

/** A writable cluster `c8` on a server with OAuth over the server's own wire. */
async function cluster(routes: Readonly<Record<string, RawRoute>>, unchecked = false) {
  const engine = await startRawEngine(routes)
  closers.push(() => engine.close())
  const registry = createEngineRegistry(
    [{ id: "c8", baseUrl: engine.baseUrl, flavor: "camunda8", readOnly: false }],
    (e) => providerForEntry(e).createClient(e, { type: "none" }),
    { authenticated: true, contractRuntime: contractRuntimeOf },
  )
  const sent = () => engine.seen.map(({ method, path, body }) => `${method} ${path} ${body}`.trim())
  const asked = () => engine.seen.map(({ method, path }) => `${method} ${path}`)
  return { sent, asked, call: served(registry, { unchecked }) }
}

const lines = (plan?: Plan) => plan?.requests.map(({ method, path }) => `${method} ${path}`)

const auditOf = (outcome: string, reference: string) =>
  `write engine_cancel_process_instance ${outcome} ref=${reference} engine="c8" caller="alice" processInstanceId="${KEY}" reason="${REASON}"`

const cancel = (extra: object = {}) => ({
  processInstanceId: KEY,
  reason: REASON,
  engine: "c8",
  ...extra,
})

describe("engine_cancel_process_instance on a writable cluster", () => {
  it("plans exactly the requests it then sends, its version read on each call, with the audit line's reference", async () => {
    const { call, sent, asked } = await cluster(CANCELLED)
    const result = await call(cancel())
    const ref = /ref=(\d+)/.exec(auditLines()[0] ?? "")?.[1] ?? "none"
    expect(result.plan).toMatchObject({
      tool: "engine_cancel_process_instance",
      engine: "c8",
      targets: { processInstanceId: KEY },
    })
    expect(asked()).toEqual(lines(result.plan))
    expect(result.isError).toBe(false)
    expect(JSON.parse(result.text)).toEqual({
      success: true,
      processInstanceId: KEY,
      operationReference: Number(ref),
    })
    expect(sent()).toEqual([
      "GET /topology",
      `GET /process-instances/${KEY}`,
      `${POST} {"operationReference":${ref}}`,
    ])
    expect(auditLines()).toEqual([auditOf("done", ref)])

    // Each call builds the cluster's writes anew, so a second cancel reads the version again.
    const again = await call(cancel())
    expect(asked().slice(3)).toEqual(lines(again.plan))
  })

  it.each([
    {
      what: "a 403: forbidden, naming the grant",
      post: answer(403, {
        title: "FORBIDDEN",
        detail: "Insufficient permissions to perform operation 'CANCEL_PROCESS_INSTANCE'",
      }),
      outcome: "failed",
      text: /^\[forbidden\] .* This change needs the permission CANCEL_PROCESS_INSTANCE on the cluster/,
    },
    {
      what: "a 404 of an instance the search showed running: ended since",
      post: answer(404, { title: "NOT_FOUND", detail: "no such process was found" }),
      outcome: "failed",
      text: /^\[rejected\] Instance \d+ ended before the cancel reached it, though the cluster's search still showed it running\. Pulse cancelled nothing\./,
    },
    {
      what: "a 504: may have applied, said once",
      post: answer(504, { title: "DEADLINE_EXCEEDED", detail: "Request timed out" }),
      outcome: "may-have-applied",
      text: /^\[engineFailure\] \[504 DEADLINE_EXCEEDED\] Request timed out \(engine c8\)\. The cluster may have applied the change, so check its state before you try again\.$/,
    },
  ])("fails with $what", async ({ post, outcome, text }) => {
    const { call } = await cluster({ ...CANCELLED, [POST]: post })
    const result = await call(cancel())
    expect(result.isError).toBe(true)
    expect(result.text).toMatch(text)
    expect(result.text.match(/may have applied/g)?.length ?? 0).toBeLessThanOrEqual(1)
    const ref = /ref=(\d+) /.exec(auditLines()[0] ?? "")?.[1]
    expect(ref).toMatch(/^\d+$/)
    expect(auditLines()).toEqual([auditOf(outcome, ref ?? "")])
  })

  it.each([
    {
      what: "a called instance, naming its root",
      routes: {
        [`GET /process-instances/${KEY}`]: answer(
          200,
          instance({ parentProcessInstanceKey: ROOT, rootProcessInstanceKey: ROOT }),
        ),
      },
      sent: ["GET /topology", `GET /process-instances/${KEY}`],
      text: `[rejected] Instance ${KEY} was called by root instance ${ROOT}, and a cluster cancels a root instance alone, so Pulse cancelled nothing. Cancel root instance ${ROOT}: the instances it called end with it.`,
    },
    {
      what: "an instance that ended",
      routes: { [`GET /process-instances/${KEY}`]: answer(200, instance({ state: "TERMINATED" })) },
      sent: ["GET /topology", `GET /process-instances/${KEY}`],
      text: `[rejected] Instance ${KEY} is not running on this cluster, so Pulse cancelled nothing.`,
    },
  ])("refuses $what before any write, as refused", async ({ routes, ...expected }) => {
    const { call, sent } = await cluster({ ...CANCELLED, ...routes })
    const result = await call(cancel())
    expect({ isError: result.isError, text: result.text }).toEqual({
      isError: true,
      text: expected.text,
    })
    expect(sent()).toEqual(expected.sent)
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_cancel_process_instance refused /),
    ])
  })

  it("refuses a Camunda 7 instance's id before anything is sent, as refused", async () => {
    const { call, sent } = await cluster(CANCELLED)
    const result = await call(cancel({ processInstanceId: "pi-1" }))
    expect(result.text).toMatch(/^\[INVALID_SELECTION\] processInstanceId "pi-1" is no instance/)
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_cancel_process_instance refused /),
    ])
  })
})

describe("a blank reason for engine_cancel_process_instance", () => {
  it("is refused by the input, which the server checks before a plan is signed", () => {
    const input = cancelProcessInstanceInput
    for (const reason of ["", "   "]) {
      const refused = input.safeParse({ processInstanceId: "pi-1", reason })
      expect(refused.error?.issues.map(({ path }) => path)).toEqual([["reason"]])
    }
    expect(input.parse({ processInstanceId: "pi-1", reason: " Withdrawn. " }).reason).toBe(
      "Withdrawn.",
    )
  })

  it("is refused by the handler all the same, on Camunda 7, sending nothing", async () => {
    const { engine, call } = await camunda7({}, true)
    const result = await call({ processInstanceId: "pi-1", reason: "  " })
    expect(result.text).toBe(
      "[rejected] A cancel of instance pi-1 needs a reason, so Pulse cancelled nothing.",
    )
    expect(engine.requests).toEqual([])
  })

  it("is refused by the handler all the same, on a cluster, sending nothing, as refused", async () => {
    const { call, sent } = await cluster(CANCELLED, true)
    const result = await call(cancel({ reason: " " }))
    expect(result.text).toBe(
      `[rejected] A cancel of instance ${KEY} needs a reason, so Pulse cancelled nothing.`,
    )
    expect(sent()).toEqual([])
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_cancel_process_instance refused /),
    ])
  })
})
