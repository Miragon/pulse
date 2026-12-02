/**
 * The writer of a recording (recording.ts): a recorder in Node runs a page's reads once against a
 * live server through `recordToolCalls`, which keeps of each answer what the page reads
 * (`RecordedRead`), each connection's by its own reads where the page names several, refuses a
 * page that calls a tool the server does not mark read-only (`pageToolRefusals`) and keeps what a
 * server listed of the page's tools (`recordedToolList`). A page that reads live never holds it.
 */
import type { ListedTool, RecordedToolList } from "../protocol/recording-format.js"
import { subsetSchema } from "../protocol/schema-subset.js"
import { decodeToolResult, type ToolResult } from "../protocol/tool-result.js"
import type { ToolCaller } from "./browser-view-host.js"
import { keptAnswer, textReplacer, type RecordedRead } from "./recorded-answer.js"
import type { ConnectorCalls, RecordedToolCall } from "./recording.js"

export type { ListedSchema, ListedTool, RecordedToolList } from "../protocol/recording-format.js"

/** A result's text parts, each as its text. */
function textParts(result: ToolResult): { type: string; text: string }[] {
  return (result.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => ({ type: "text", text: part.text ?? "" }))
}

/**
 * A result as a recording keeps it: a tool's error with its text, which the page words as the
 * server's; an answer's data (`decodeToolResult`) as `read` keeps it (`keptAnswer`), an object as
 * its structured data, anything else as its text, a text alone through `text`, since it is free
 * text; an answer with neither as none.
 */
function keptResult(
  result: ToolResult,
  read: RecordedRead,
  text: ((text: string) => string) | null,
  lack: (path: string) => void,
): ToolResult {
  if (result.isError) return { isError: true, content: textParts(result) }
  if (result.structuredContent == null && textParts(result).length === 0) return { content: [] }
  const { data, lacking } = keptAnswer(decodeToolResult(result), read, { text })
  lacking.forEach(lack)
  if (typeof data === "object" && data !== null) return { structuredContent: data }
  const shown = typeof data === "string" ? (text?.(data) ?? data) : JSON.stringify(data)
  return { content: [{ type: "text", text: shown }] }
}

export interface RecordToolCallsOptions {
  /**
   * Per tool the page calls, what a recording keeps of its answers: the paths the page reads, its
   * free text and its BPMN diagrams (`RecordedRead`, typed by `recordedRead`). A call to a tool
   * without one is refused before it is made, so no answer is ever recorded whole.
   */
  readonly reads: Readonly<Record<string, RecordedRead>>
  /**
   * Each connection beside the page's own, by the name a call gives it: a call that names one is
   * kept as its entry's `reads` says (an entry without them refuses every call to it unmade), any
   * other call as `reads` above, the page's own, so one tool keeps what the page reads of it on
   * each connection.
   */
  readonly connectors?: Readonly<Record<string, ConnectorCalls>>
  /**
   * Keep free text as it came (each read's `text`, a diagram's documentation and annotations).
   * Default false: each distinct text is replaced by a placeholder of its own.
   */
  readonly keepText?: boolean
}

/** A path a page reads that a tool's answer lacked: the server renamed or dropped the field. */
export interface LackingPath {
  readonly tool: string
  readonly path: string
  /** The connection whose answer lacked it; absent for the page's own. */
  readonly connector?: string
}

/** A recorder of a page's calls (`recordToolCalls`). */
export interface ToolCallRecorder {
  /** The caller to read through: it answers as the live one does and records what it answered. */
  readonly callTool: ToolCaller
  /** Every call answered, in the order answered, kept as its read says. */
  readonly calls: RecordedToolCall[]
  /** The paths the reads name that an answer lacked, each once per tool and connection. */
  readonly lacking: LackingPath[]
}

/**
 * What a recording keeps of a call of `tool` on `connector` (none: the page's own): its entry's
 * read in `connectors` where that names the connection, else its read in `reads`. Throws, naming
 * the tool and the connection, where none says it.
 */
function readOf(
  tool: string,
  connector: string | undefined,
  { reads, connectors = {} }: RecordToolCallsOptions,
): RecordedRead {
  const entry =
    connector !== undefined && Object.hasOwn(connectors, connector)
      ? connectors[connector]
      : undefined
  const named = entry === undefined ? reads : (entry.reads ?? {})
  const read = Object.hasOwn(named, tool) ? named[tool] : undefined
  if (read !== undefined) return read
  const on = entry === undefined ? "" : ` on ${String(connector)}`
  throw new Error(
    `${tool}${on} has no read in the recorder's reads: name what the page reads of it`,
  )
}

/**
 * Records every call that `callTool` answers, in the order answered, kept as `reads` says (the
 * paths the page reads, nothing else; its free text replaced unless `keepText`; its diagrams
 * without what the engine runs): the calls of a recording, which a recorder sorts and writes with
 * its `asOf` and zone. A call to another connection than the caller's own keeps its name and, where
 * `connectors` names that connection, its entry's reads; a refused call records nothing, and a call
 * to a tool its reads do not name is refused unmade.
 */
export function recordToolCalls(
  callTool: ToolCaller,
  options: RecordToolCallsOptions,
): ToolCallRecorder {
  const calls: RecordedToolCall[] = []
  const lacking: LackingPath[] = []
  const text = options.keepText === true ? null : textReplacer()
  const recording: ToolCaller = async (tool, args, callOptions) => {
    const connector = callOptions?.connector
    const read = readOf(tool, connector, options)
    const result = await callTool(tool, args, callOptions)
    const at = connector === undefined ? { tool } : { tool, connector }
    const lack = (path: string) => {
      const same = (each: LackingPath) =>
        each.tool === tool && each.path === path && each.connector === connector
      if (!lacking.some(same)) lacking.push({ ...at, path })
    }
    calls.push({
      tool,
      arguments: args,
      result: keptResult(result, read, text, lack),
      ...(connector === undefined ? {} : { connector }),
    })
    return result
  }
  return { callTool: recording, calls, lacking }
}

/**
 * What a recording keeps of a server's `tools/list` (`listed`): each of `tools`, those the page
 * calls on that server, that the server lists, in the order of `tools`, with its name, its input
 * schema, its output schema where the server gives one, each cut to what the check of a copy's
 * recording reads (`subsetSchema`: no title, description, example, default or bound at any depth),
 * and its `readOnlyHint`, never its description or any other field, under `connector`, the
 * connection's name (none for the page's own). A list of every tool would hold what the page never
 * calls and change with each of them: a server lists dozens (the Pulse MCP server's read-only list
 * 53 tools in some 50 KB), and the page's few are what a check of its calls reads
 * (`recordingFindings` of `./testing`).
 */
export function recordedToolList(
  listed: readonly ListedTool[],
  tools: readonly string[],
  connector?: string,
): RecordedToolList {
  const byName = new Map(listed.map((tool) => [tool.name, tool]))
  const kept = tools.flatMap((name) => {
    const tool = byName.get(name)
    if (tool === undefined) return []
    const { inputSchema, outputSchema } = tool
    const readOnlyHint = tool.annotations?.readOnlyHint
    return [
      {
        name,
        ...(inputSchema === undefined ? {} : { inputSchema: subsetSchema(inputSchema) }),
        ...(outputSchema === undefined ? {} : { outputSchema: subsetSchema(outputSchema) }),
        ...(readOnlyHint === undefined ? {} : { annotations: { readOnlyHint } }),
      },
    ]
  })
  return connector === undefined ? { tools: kept } : { connector, tools: kept }
}

/**
 * Why a recorder refuses a page that calls `pageTools` on a server that lists `listed`, one line
 * each: a tool the server does not list, and one it lists without `readOnlyHint: true`, since a
 * page writes nothing. None for a page that calls only tools that read.
 */
export function pageToolRefusals(
  pageTools: readonly string[],
  listed: readonly ListedTool[],
): string[] {
  const byName = new Map(listed.map((tool) => [tool.name, tool]))
  return pageTools.flatMap((name) => {
    const tool = byName.get(name)
    if (tool === undefined) return [`${name} is no tool of the server, so the page's call fails`]
    if (tool.annotations?.readOnlyHint === true) return []
    return [
      `${name} is not marked read-only (readOnlyHint: true), and a page writes nothing: ` +
        "it calls only tools that read",
    ]
  })
}
