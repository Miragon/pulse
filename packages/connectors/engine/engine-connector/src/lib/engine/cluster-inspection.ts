/**
 * A Camunda 8 cluster's instance as c8-core selects and inspects it (#963), in the server's cuts:
 * the one selection by business key and process (`InstanceSelection`), the view with the keys of
 * Camunda 7's answer (`ClusterInspection`) and the one reading of a variable's value
 * (`ClusterValues`), so `pulse inspect` answers alike. The server binds what differs per
 * surface: the lists' limits, which Camunda 7's answer has too, the cut of an incident's message
 * (`truncateMessage`), the condensed and bounded form of its whole text, and how a value's JSON is
 * read: an integer beyond 2^53 as its digits (`parseExactJson`), cut past 2,000 characters as every
 * variable read. Of the engine module's shipped code only src/lib/engine imports c8-core, so the
 * tools' builders read through here; the words of a refusal stay theirs (data/cluster-inspect.ts).
 */

import type { Selection } from "@miragon/pulse-c7-core"
import {
  ClusterInspection,
  type ClusterInspectionView,
  type ClusterValue,
  ClusterValues,
  type InstanceSelected,
  InstanceSelection,
  type InstanceStateWord,
  StateWords,
} from "@miragon/pulse-c8-core"
import type {
  InstanceDetail,
  InstanceState,
  ProcessRuntime,
  Variable,
} from "@miragon/pulse-engine-core"
import {
  type InspectArgs,
  MAX_INCIDENTS,
  MAX_TIMELINE_ENTRIES,
  MAX_VARIABLES,
  MAX_WAIT_STATES,
} from "../core-adapter/composites.js"
import { boundFailureText, condenseStacktrace, truncateMessage } from "../mcp/failure-text.js"
import { MAX_VARIABLE_VALUE_CHARS } from "../mcp/variable-truncation.js"
import { changedByParse, parseExactJson } from "./exact-json.js"

export type { ClusterValue }

/** The most matches a selection reads before it refuses as unsettled, which the refusal names. */
export const MOST_MATCHES: number = InstanceSelection.MOST_MATCHES

const readJson = (text: string) => ({ value: parseExactJson(text), changed: changedByParse(text) })
const CUT_VALUES = { readJson, mostCharacters: MAX_VARIABLE_VALUE_CHARS }

/** The value of `variable` for the model, cut past 2,000 characters unless `whole`. */
export function clusterValueOf(variable: Variable, whole = false): ClusterValue {
  return ClusterValues.of(variable, whole ? { readJson } : CUT_VALUES)
}

/** The cluster's word for an instance's state, as its history and its inspection name it. */
export const clusterStateWord = (state: InstanceState): InstanceStateWord => StateWords.of(state)

/**
 * The one instance `asked` selects on the cluster, or why it selects none; Camunda 7's
 * `processDefinitionKey` is a cluster's BPMN process id.
 */
export function selectClusterInstance(
  runtime: ProcessRuntime,
  { businessKey, processDefinitionKey, latest }: Selection,
): Promise<InstanceSelected> {
  return InstanceSelection.of(runtime, {
    ...(businessKey === undefined ? {} : { businessKey }),
    ...(processDefinitionKey === undefined ? {} : { bpmnProcessId: processDefinitionKey }),
    latest,
  })
}

/** The answer of `engine_inspect_process_instance` for the cluster's instance `detail`. */
export function clusterInspectView(
  detail: InstanceDetail,
  asked: Pick<InspectArgs, "includeVariables" | "includeHistory" | "includeStacktraces">,
): ClusterInspectionView<string> {
  return ClusterInspection.of<string>(detail, {
    cutMessage: (line) => truncateMessage(line) ?? undefined,
    history: asked.includeHistory === true,
    most: {
      waitingAt: MAX_WAIT_STATES,
      incidents: MAX_INCIDENTS,
      variables: MAX_VARIABLES,
      timeline: MAX_TIMELINE_ENTRIES,
    },
    ...(asked.includeVariables === true ? { variables: CUT_VALUES } : {}),
    ...(asked.includeStacktraces === true
      ? { stacktrace: (text: string) => boundFailureText(condenseStacktrace(text)) }
      : {}),
  })
}
