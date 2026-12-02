/**
 * A copy's recording held to the tools its servers listed (`recordingFindings`): the tool list the
 * recorder kept of each server (`toolLists`, `recordedToolList`) and, where a copy reads one, the
 * server's list now. The recorded list was written in the same run as the calls, so it catches a
 * recording edited by hand or out of step with it; a server that changed since shows only against
 * its list now. Each call is held to its tool on the subset of JSON Schema that `toolCallFindings`
 * names, so what the subset leaves out (a `$ref`, a bound, an answer's required keys, whether
 * `readOnlyHint` tells the truth) passes unseen.
 */
import type {
  RecordedToolCall,
  RecordedToolList,
  ToolRecording,
} from "../protocol/recording-format.js"
import { toolCallFindings } from "./tool-call-findings.js"

export interface RecordingFindingsOptions {
  /**
   * Each server's tools as it lists them now, where a copy reads one (a stand-in in its tests, or
   * the server itself), one list per connection as the recording's `toolLists`: `connector`
   * absent for the page's own. Each call is held to its server's list here as to the recorded one:
   * what shows a server that changed since the recording.
   */
  readonly listed?: readonly RecordedToolList[]
}

/** Where a list came from, in a line. */
const RECORDED = "recorded tool list"
const NOW = "tool list now"

/** A call in a line: its tool, and the connection it went to where it is not the page's own. */
const nameOf = ({ tool, connector }: RecordedToolCall) =>
  connector === undefined ? tool : `${tool} on ${connector}`

/** The list of `lists` that holds the tools of `connector` (none: the page's own). */
const listOf = (lists: readonly RecordedToolList[], connector: string | undefined) =>
  lists.find((list) => list.connector === connector)

/** What `call` breaks of its server's `list` from `origin`, each line naming the call and the list. */
function listFindings(call: RecordedToolCall, list: RecordedToolList, origin: string): string[] {
  const tool = list.tools.find((each) => each.name === call.tool)
  if (tool === undefined)
    return [`${nameOf(call)} is missing from the ${origin}, so the call fails`]
  return toolCallFindings(call, tool).map((line) => `${nameOf(call)} ${line} (${origin})`)
}

/** What `call` breaks of the recorded list of its server; a server without one is a finding. */
function recordedFindings(call: RecordedToolCall, lists: readonly RecordedToolList[]): string[] {
  const list = listOf(lists, call.connector)
  if (list !== undefined) return listFindings(call, list, RECORDED)
  return [
    `${nameOf(call)}: the recording holds no tool list of its server, so nothing holds the call: ` +
      "record the page again",
  ]
}

/**
 * What a copy's `recording` breaks of the tools its servers listed, one line each, naming the call
 * (its tool, and its connection beside the page's own) and the list it breaks: a tool its server's
 * list lacks, one not marked read-only (`readOnlyHint: true`), arguments the tool's input schema
 * refuses and an answer its output schema refuses, held to the recorded list of the server
 * (`toolLists`) and, where `options.listed` gives it, to the server's list now. None for a
 * recording its lists take.
 *
 * The check is a subset of JSON Schema, by key paths and JSON types (`type`, `enum`, `const`,
 * `properties` with a key they do not name, closed or open, `additionalProperties` as a map's
 * values, `required` on the arguments, `items`, `anyOf` and `oneOf` as a union): below a `$ref`,
 * an `allOf`, a `not`, an `if` or a keyword that takes keys beside `properties` it checks nothing,
 * no bound (`minimum`, `pattern`, `format` …) and no answer's required keys, since a recording
 * keeps only what the page reads. Annotations are the server's own claims, which MCP calls
 * untrusted: a server that marks a tool read-only and writes with it is not caught. A recording
 * made before the tool lists holds none, and only `options.listed` holds its calls.
 */
export function recordingFindings(
  recording: Pick<ToolRecording, "calls" | "toolLists">,
  options: RecordingFindingsOptions = {},
): string[] {
  const { toolLists } = recording
  const { listed = [] } = options
  const findings = recording.calls.flatMap((call) => {
    const now = listOf(listed, call.connector)
    return [
      ...(toolLists === undefined ? [] : recordedFindings(call, toolLists)),
      ...(now === undefined ? [] : listFindings(call, now, NOW)),
    ]
  })
  return [...new Set(findings)]
}
