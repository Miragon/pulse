import { describe, expect, it } from "vitest"
import { QueryClient } from "@tanstack/react-query"
import { readCall } from "./read-call.js"
import type { ToolCallOptions } from "./view-host.js"

/**
 * `readCall` past TanStack: the hold needs the read's query, so a read its query cache no longer
 * holds aborts its call at once (the queries' own cases: `tool-query.signal.test.tsx`).
 */

describe("a read's call", () => {
  it("is aborted at once where the query cache holds no query of its key", () => {
    const sent: ToolCallOptions[] = []
    const reader = new AbortController()
    const send = (options: ToolCallOptions) => {
      sent.push(options)
      return new Promise<never>(() => undefined)
    }
    void readCall(send, {
      client: new QueryClient(),
      queryKey: ["test:gone"],
      signal: reader.signal,
    })
    expect(sent[0]?.signal?.aborted).toBe(false)
    reader.abort()
    expect(sent[0]?.signal?.aborted).toBe(true)
  })
})
