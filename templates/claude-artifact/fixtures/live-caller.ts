import {
  PageCallError,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"

/**
 * The live page's caller (`MCP_URL=… pnpm dev`, fixtures/live.tsx): each call goes to the dev
 * server, which calls the Pulse MCP server at MCP_URL through the recorder's client
 * (scripts/live-calls.ts) for a tool of PAGE_TOOLS alone. The browser holds no credential of the
 * server's and loads no address of it (only an `unavailable` refusal's detail may name the
 * address): it sends `{ name, arguments }` to its own origin and gets the tool's result back, a
 * tool's `isError` result too, or a refusal with a page error code. Never part of dist/app.js.
 */

/** Where the dev server answers the page's calls, on the page's own origin. */
export const LIVE_CALL_PATH = "/__pulse/call"

/** A call as the page sends it. */
export interface LiveCall {
  readonly name: string
  readonly arguments: Record<string, unknown>
}

/** The dev server's answer: the tool's result, or why it made no call (a page error code). */
export type LiveAnswer =
  | { readonly result: ToolResult }
  | { readonly code: PageCallError["code"]; readonly detail: string }

export interface LiveCallerOptions {
  /** The page's connector, as the artifact names it: a call naming another is not connected. */
  readonly connector: string
  /** The dev server's origin; default the page's own. */
  readonly origin?: string
}

/** The page's caller over the dev server's {@link LIVE_CALL_PATH}. */
export function liveToolCaller({ connector, origin = "" }: LiveCallerOptions): ToolCaller {
  return async (tool, args, options = {}) => {
    const at = { tool, connector: options.connector ?? connector }
    if (at.connector !== connector) {
      throw new PageCallError("not_connected", `The live page reads ${connector} only.`, at)
    }
    const call: LiveCall = { name: tool, arguments: args }
    const response = await fetch(`${origin}${LIVE_CALL_PATH}`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(call),
      signal: options.signal,
    })
    const answer = (await response.json().catch(() => null)) as LiveAnswer | null
    if (response.ok && answer !== null && "result" in answer) return answer.result
    const refused = answer !== null && "code" in answer ? answer : undefined
    throw new PageCallError(
      refused?.code ?? "unavailable",
      refused?.detail ?? `The dev server answered ${String(response.status)}.`,
      at,
    )
  }
}
