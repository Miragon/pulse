/**
 * The recording format, as data: a page's calls recorded once against live servers
 * (`recordToolCalls`, src/ui/record-tool-calls.ts), replayed without them (`playRecording`,
 * src/ui/recording.ts) and checked against the tools the servers listed (`recordingFindings` of
 * `./testing`). Types only, so the page half that writes and replays a recording and the Node test
 * aids that check it read one format.
 */
import type { ToolResult } from "./tool-result.js"

/** One call of a recording, its answer as the page's read keeps it (`recordToolCalls`). */
export interface RecordedToolCall {
  readonly tool: string
  readonly arguments: Readonly<Record<string, unknown>>
  readonly result: ToolResult
  /** The connection the call went to; absent for the page's own. */
  readonly connector?: string
}

/** A JSON Schema as a server lists one, read as plain data. */
export type ListedSchema = Readonly<Record<string, unknown>>

/** A tool as a server lists it (`tools/list`): its name, its schemas and its annotations. */
export interface ListedTool {
  readonly name: string
  /** The JSON Schema of its arguments. */
  readonly inputSchema?: ListedSchema
  /** The JSON Schema of its structured answer, where the server gives one. */
  readonly outputSchema?: ListedSchema
  /**
   * Its hints about what it does, `readOnlyHint` among them: the server's own claims, which MCP
   * calls untrusted, so a tool that says it only reads and writes is not caught by them.
   */
  readonly annotations?: { readonly readOnlyHint?: boolean }
}

/**
 * One server's tools as its `tools/list` listed them when the page was recorded: those the page
 * calls on it, each with its schemas cut to what the check reads and its `readOnlyHint`
 * (`recordedToolList`). `connector` names the connection as a recorded call does, absent for the
 * page's own.
 */
export interface RecordedToolList {
  readonly connector?: string
  readonly tools: readonly ListedTool[]
}

/**
 * The calls of one load of a page, all made in one run (ids are per engine boot, so recordings are
 * never joined): when they ran, the zone the days were counted in, every call with its answer and
 * the tools each server listed for them.
 */
export interface ToolRecording {
  /** When the calls ran: the page's clock on replay, so relative times read as they did. */
  readonly asOf: string
  /** The IANA zone the days were counted in: the page's on replay, so the calls match. */
  readonly timeZone: string
  readonly calls: readonly RecordedToolCall[]
  /**
   * Each server's tools as it listed them when the calls ran, one list per connection the page
   * calls: what `recordingFindings` holds the calls to. Absent in a recording made before the
   * lists, which replays as it did.
   */
  readonly toolLists?: readonly RecordedToolList[]
}
