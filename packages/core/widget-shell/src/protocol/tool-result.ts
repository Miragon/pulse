/** No React, no SDK: the server tests and the view runtime decode tool results the same way. */

export interface ToolResult {
  content?: ReadonlyArray<{ type: string; text?: string }>
  structuredContent?: unknown
  isError?: boolean
}

function firstText(result: ToolResult | null | undefined): string | undefined {
  return result?.content?.find((block) => typeof block.text === "string")?.text
}

/**
 * Where a call went: the tool it named and the connection it reached, by the name the page knows
 * that connection under (a page's read knows it, a chat's view never).
 */
export interface ToolCallSite {
  readonly tool?: string
  readonly connector?: string
}

/**
 * A tool's own `isError` answer (a validation error, an engine 404), not a transport failure.
 * The message is the tool's text, so `describeError` reads it like any other failure; the call's
 * site names the connection whose tool answered so, which the words name where the text names no
 * engine.
 */
export class ToolResultError extends Error {
  readonly result: ToolResult
  /** The tool the call named; none where the decoder was not told. */
  readonly tool: string | undefined
  /** The connection whose tool answered, by the name the page knows it under; none in a chat. */
  readonly connector: string | undefined

  constructor(result: ToolResult, site: ToolCallSite = {}) {
    super(firstText(result) ?? "Tool call failed")
    this.name = "ToolResultError"
    this.result = result
    this.tool = site.tool
    this.connector = site.connector
  }
}

/**
 * `isError` throws {@link ToolResultError} of the call's `site`; then `structuredContent` (when
 * not null); then the first text block, JSON-decoded or as the text itself (a tool that answers in
 * text only); else the result as it is. A `*_data` feed answers in its text block only, a show
 * tool in `structuredContent`.
 */
export function decodeToolResult<T>(result: ToolResult, site?: ToolCallSite): T {
  if (result?.isError) throw new ToolResultError(result, site)
  if (result?.structuredContent != null) return result.structuredContent as T
  const text = firstText(result)
  if (text === undefined) return result as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as T
  }
}
