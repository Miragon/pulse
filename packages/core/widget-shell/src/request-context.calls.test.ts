/**
 * The tool call under way (`currentMcpCall`): what a call keeps for its own reads alone keys on it
 * (the engine module's Camunda 8 runtime, through c8-core's `CurrentCall`), so it must stand for
 * one tool call and no other, and stay with the work that call started.
 */

import { describe, expect, it } from "vitest"
import {
  currentMcpCall,
  getMcpRequestInfo,
  installMcpRequestContext,
  type McpMiddlewareHost,
  runWithMcpRequestInfo,
} from "./request-context.js"

type Middleware = (ctx: unknown, next: () => Promise<unknown>) => Promise<unknown>

/** The middleware `installMcpRequestContext` registers, by pattern. */
function installed(): Record<string, Middleware> {
  const middlewares: Record<string, Middleware> = {}
  const use = (pattern: string, fn: Middleware) => {
    middlewares[pattern] = fn
    return server
  }
  const server = { use } as McpMiddlewareHost
  installMcpRequestContext(server)
  return middlewares
}

const REQUEST = {
  request: { header: (name: string) => (name === "Authorization" ? "Bearer t" : undefined) },
}

describe("currentMcpCall", () => {
  it("is none outside a call, and in a request outside its tool calls", async () => {
    const hooks = installed()
    expect(currentMcpCall()).toBeUndefined()
    let inRequest: unknown = "sentinel"
    await hooks["mcp:*"](REQUEST, async () => {
      inRequest = currentMcpCall()
    })
    expect(inRequest).toBeUndefined()
  })

  it("is an object of its own per tool call of one request, with the request's caller", async () => {
    const hooks = installed()
    const seen: { call: unknown; info: unknown }[] = []
    const toolCall = () =>
      hooks["mcp:tools/call"]({}, async () => {
        seen.push({ call: currentMcpCall(), info: getMcpRequestInfo() })
      })
    await hooks["mcp:*"](REQUEST, async () => {
      await Promise.all([toolCall(), toolCall()])
    })

    const [first, second] = seen
    expect(first.call).toBeTypeOf("object")
    expect(second.call).toBeTypeOf("object")
    expect(first.call).not.toBe(second.call)
    expect(seen.map(({ info }) => info)).toEqual([
      { authUserId: undefined, authorization: "Bearer t" },
      { authUserId: undefined, authorization: "Bearer t" },
    ])
  })

  it("stays with the work its call started, also what is still out when the call answered", async () => {
    const hooks = installed()
    let answer: () => void = () => undefined
    const later = new Promise<void>((resolve) => {
      answer = resolve
    })
    let call: unknown
    let stillOut: Promise<unknown> = Promise.resolve()
    await hooks["mcp:tools/call"]({}, async () => {
      call = currentMcpCall()
      stillOut = later.then(() => currentMcpCall())
    })
    let next: unknown
    await hooks["mcp:tools/call"]({}, async () => {
      next = currentMcpCall()
      answer()
    })

    expect(await stillOut).toBe(call)
    expect(next).not.toBe(call)
    expect(currentMcpCall()).toBeUndefined()
  })

  it("is an object of its own per run of the test seam", () => {
    const info = { authUserId: "ada" }
    const first = runWithMcpRequestInfo(info, currentMcpCall)
    const second = runWithMcpRequestInfo(info, currentMcpCall)

    expect(first).toBeTypeOf("object")
    expect(second).not.toBe(first)
  })
})
