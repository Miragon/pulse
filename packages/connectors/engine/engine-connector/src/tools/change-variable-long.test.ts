import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { InstanceId } from "@miragon/pulse-engine-core"
import { createToolRegistrar, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import {
  createEngineRegistry,
  type EngineRegistry,
  resolveEngine,
} from "../lib/engine/resolve-engine.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { type RawRoute, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import { providerForEntry } from "../providers/index.js"
import { registerTools } from "./index.js"

/**
 * #919: on Camunda 7, the `valueJson` the server's engine contract reads of a Long past 2^53 (the
 * instance screen's, the web app's) goes back through `engine_change_variable` unchanged, and the
 * engine gets the number with every digit, its type kept Long; the request body as the socket saw
 * it, since a body read as JSON would round it.
 */

const BEYOND_2_53 = "9007199254740993"
const LEDGER = `{"type":"Long","value":${BEYOND_2_53},"valueInfo":{}}`

const closers: (() => Promise<void>)[] = []

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(closers.splice(0).map((close) => close()))
})

const raw =
  (text: string): RawRoute =>
  (res) => {
    res.writeHead(200, "", { "Content-Type": "application/json" })
    res.end(text)
  }

/** The engine module's tool `engine_change_variable` over `registry`, called as alice. */
function changeVariable(registry: EngineRegistry) {
  const recording = recordingModuleServer()
  registerTools(withServedEngines(createToolRegistrar(recording.server, registry), registry))
  return async (args: Record<string, unknown>) => {
    const tool = recording.tool("engine_change_variable")
    const valid = (tool.config.inputSchema as z.ZodType).parse(args) as Record<string, unknown>
    return runWithMcpRequestInfo({ authUserId: "alice" }, () => tool.call(valid))
  }
}

describe("a Long past 2^53 the server read, written back", () => {
  it("reaches the engine with every digit, its type kept", async () => {
    const engine = await startRawEngine({
      "GET /process-instance/pi-1": raw('{"id":"pi-1","suspended":false,"ended":false}'),
      "GET /process-instance/pi-1/variables": raw(`{"ledger":${LEDGER}}`),
      "GET /process-instance/pi-1/variables/ledger": raw(LEDGER),
      "PUT /process-instance/pi-1/variables/ledger": (res) => res.writeHead(204).end(),
    })
    closers.push(() => engine.close())
    const registry = createEngineRegistry([{ id: "prod", baseUrl: engine.baseUrl }], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const [ledger] =
      (await runtimeOf(resolveEngine("prod", registry)).getInstanceVariables(
        InstanceId("pi-1"),
        "ledger",
      )) ?? []

    const result = await changeVariable(registry)({
      processInstanceId: "pi-1",
      variableName: "ledger",
      valueJson: ledger?.valueJson,
    })

    expect(ledger).toMatchObject({ valueJson: BEYOND_2_53, kind: "integer", type: "Long" })
    expect(result.isError).not.toBe(true)
    expect(
      engine.seen.filter(({ method }) => method === "PUT").map(({ path, body }) => [path, body]),
    ).toEqual([
      ["/process-instance/pi-1/variables/ledger", `{"value":${BEYOND_2_53},"type":"Long"}`],
    ])
  })
})
