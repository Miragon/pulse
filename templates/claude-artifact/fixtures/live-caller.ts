import {
  PageCallError,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"

/**
 * The live page's caller (`MCP_URL=… pnpm dev`, fixtures/live.tsx): each call goes to the dev
 * server, which calls the server of the connector the call names through the recorder's client
 * (scripts/live-calls.ts), the page's own at MCP_URL and another of CONNECTORS at MCP_URL_<ID>, for
 * a tool that connector's entry names alone. The browser holds no credential of a server's and
 * loads no address of one (only an `unavailable` refusal's detail may name an address): it sends
 * `{ name, arguments, connector }` to its own origin and gets the tool's result back, a tool's
 * `isError` result too, or a refusal with a page error code. Never part of dist/app.js.
 */

/** Where the dev server answers the page's calls, on the page's own origin. */
export const LIVE_CALL_PATH = "/__pulse/call"

/** A call as the page sends it: the connector it names where it is not the page's own. */
export interface LiveCall {
  readonly name: string
  readonly arguments: Record<string, unknown>
  readonly connector?: string
}

/** The dev server's answer: the tool's result, or why it made no call (a page error code). */
export type LiveAnswer =
  | { readonly result: ToolResult }
  | { readonly code: PageCallError["code"]; readonly detail: string }

export interface LiveCallerOptions {
  /** The page's own connector, as the artifact names it: a call naming none goes to it. */
  readonly connector: string
  /** The dev server's origin; default the page's own. */
  readonly origin?: string
}

/** The page's caller over the dev server's {@link LIVE_CALL_PATH}. */
export function liveToolCaller({ connector, origin = "" }: LiveCallerOptions): ToolCaller {
  return async (tool, args, options = {}) => {
    const at = { tool, connector: options.connector ?? connector }
    const call: LiveCall =
      at.connector === connector
        ? { name: tool, arguments: args }
        : { name: tool, arguments: args, connector: at.connector }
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
