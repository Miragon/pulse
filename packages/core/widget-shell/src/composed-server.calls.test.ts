/**
 * Each tool call through `/mcp` runs as a call of its own (`currentMcpCall`), the scope the boot
 * opens around every tool call (`installMcpRequestContext`): what a call keeps for its own reads
 * keys on it, so no two calls, not even two of one request, share one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createComposedServer } from "./composed-server.js"
import type { ModulePlugin } from "./composition.js"
import { withPlugins } from "./composed-server.test-support.js"
import { currentMcpCall, getMcpRequestInfo } from "./request-context.js"

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** What each call of the probe saw: its call before and after it waited, and its caller. */
const seen: { before: unknown; after: unknown; authorization: unknown }[] = []

const probe: ModulePlugin = {
  name: "probe",
  register: (server) => {
    server.registerTool("probe_call", { annotations: { readOnlyHint: true } }, async () => {
      const before = currentMcpCall()
      await new Promise((resolve) => setTimeout(resolve, 5))
      seen.push({
        before,
        after: currentMcpCall(),
        authorization: getMcpRequestInfo()?.authorization,
      })
      return { content: [{ type: "text" as const, text: "ok" }] }
    })
  },
}

const callOf = (id: number) => ({
  jsonrpc: "2.0",
  id,
  method: "tools/call",
  params: { name: "probe_call", arguments: {} },
})

describe("createComposedServer: a tool call's scope", () => {
  it("runs each tool call as a call of its own, two of one batch too, with the request's caller", async () => {
    seen.length = 0
    const { app } = await createComposedServer({
      info: { name: "calls-test", version: "0.0.0" },
      bundle: { jsPath: "/nonexistent/mcp-app.js" },
      env: {},
      ...withPlugins(probe),
    })
    const post = (body: unknown, version: string) =>
      app.fetch(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers: {
            host: "localhost",
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": version,
            authorization: "Bearer probe",
          },
          body: JSON.stringify(body),
        }),
      )

    const answered = async (response: Response) => [response.status, await response.text()]
    expect(await answered(await post(callOf(1), "2025-06-18"))).toEqual([200, expect.any(String)])
    const batch = await answered(await post([callOf(2), callOf(3)], "2025-03-26"))
    expect(batch).toEqual([200, expect.stringContaining('"id":3')])

    expect(seen).toHaveLength(3)
    const calls = seen.map(({ before }) => before)
    expect(new Set(calls).size).toBe(3)
    for (const { before, after, authorization } of seen) {
      expect(before).toBeTypeOf("object")
      expect(after).toBe(before)
      expect(authorization).toBe("Bearer probe")
    }
    expect(currentMcpCall()).toBeUndefined()
  })
})
