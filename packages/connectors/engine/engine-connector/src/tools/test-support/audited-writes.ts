import type { z } from "zod"
import { afterEach, beforeEach, expect, type MockInstance, vi } from "vitest"
import {
  createToolRegistrar,
  type McpRequestInfo,
  runWithMcpRequestInfo,
} from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { EngineRegistry } from "../../lib/engine/resolve-engine.js"
import { type EngineToolRegistrar, withServedEngines } from "../../lib/engine/served-engines.js"
import { registerTools } from "../index.js"
import { startFakeEngine } from "./fake-engine.js"

/** The engine module's writes with their audit lines, for the audit's wire tests. */

export const TOKEN = "eyJhbGciOiJSUzI1NiJ9.c2VjcmV0.c2lnbmF0dXJl"
const ALICE = { authUserId: "alice", authorization: `Bearer ${TOKEN}` }

let log: MockInstance<(line: string) => void>
const closers: (() => Promise<void>)[] = []

/** Catches the log and closes what a test started: call it once, at the top of a test file. */
export function auditedWrites(): void {
  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {})
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await Promise.all(closers.splice(0).map((close) => close()))
  })
}

/** Closes `started` after the test. */
export function closing<T extends { close: () => Promise<void> }>(started: T): T {
  closers.push(() => started.close())
  return started
}

/** The lines the test logged, their references as `ref=N`. */
export const auditLines = () =>
  log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))

/**
 * The engine module's tools (and `more`) over `registry`, as the plugin registers them; a call of
 * a write that answers its plan first sends its token back, as a confirmed view's write does.
 */
export function served(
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

export async function fakeEngine(routes?: Parameters<typeof startFakeEngine>[0]) {
  return closing(await startFakeEngine(routes))
}
