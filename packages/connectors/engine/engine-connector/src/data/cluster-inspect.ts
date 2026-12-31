/**
 * `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1, #963): where one instance
 * waits and why, with the keys of Camunda 7's answer, read only through the engine contract of the
 * call (`runtimeOf`), every failed read the contract's tool error (`contractToolError`). The
 * selection and the view are c8-core's, bound in lib/engine/cluster-inspection.ts; here are the
 * tool's refusals. Read anew each call, as the instance screen is: no floor.
 *
 * - The selection is Camunda 7's (c7-core's `checkSelection`, its reasons in the tools' words,
 *   `asToolError`, a NOT_FOUND saying the cluster answers as exported): an id, which must be a
 *   cluster's key (`refuseForeignId`, refused before anything is read), or a business key and a
 *   BPMN process id.
 * - Where the instances the candidates called fill the 1,000 matches a selection reads at most, it
 *   stays unsettled: the refusal says so (`UNSETTLED`) and offers a candidate's id or the filter not
 *   given, never `latest`, which takes the same candidate or refuses again.
 * - The instance is `getInstanceDetail`'s: one the cluster does not know is a NOT_FOUND.
 */

import { checkSelection, type Selection, WorkflowError } from "@miragon/pulse-c7-core"
import { InstanceId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { type InspectArgs, selectionOf } from "../lib/core-adapter/composites.js"
import {
  ambiguousSelection,
  asToolError,
  AS_EXPORTED,
} from "../lib/core-adapter/workflow-errors.js"
import {
  clusterInspectView,
  MOST_MATCHES,
  selectClusterInstance,
} from "../lib/engine/cluster-inspection.js"
import { refuseForeignId } from "../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"

const MOST = MOST_MATCHES.toLocaleString("en-US")

/** What left a selection unsettled, by c8-core's code. */
const UNSETTLED = {
  "one-of-more":
    `each of the ${MOST} matches read is the one candidate or an instance it called, which ` +
    "carries its business key, and the cluster holds more matches",
  "newest-all-called":
    `each of the ${MOST} most recently started is an instance a candidate called, which carries ` +
    "its business key",
} as const

/** The id `selection` names or its filters select, or Camunda 7's refusal. */
async function instanceIdOf(runtime: ProcessRuntime, selection: Selection): Promise<InstanceId> {
  if (selection.id !== undefined) return InstanceId(selection.id)
  const selected = await selectClusterInstance(runtime, selection)
  if (selected.kind === "selected") return selected.id
  if (selected.kind === "selection-not-found") throw new WorkflowError({ ...selected, selection })
  const { unsettled, ...reason } = selected
  throw ambiguousSelection({ ...reason, selection }, unsettled && UNSETTLED[unsettled])
}

/** The instance `args` select on the cluster `engine`, as the model reads it. */
export async function clusterInspectForModel(engine: ResolvedContractEngine, args: InspectArgs) {
  const selection = selectionOf(args)
  const failed = (error: unknown) =>
    contractToolError(asToolError(error, engine.engineId, AS_EXPORTED))
  try {
    checkSelection(selection)
  } catch (error) {
    throw failed(error)
  }
  refuseForeignId(engine, "instance", selection.id)
  const runtime = runtimeOf(engine)
  try {
    const id = await instanceIdOf(runtime, selection)
    const detail = await runtime.getInstanceDetail(id)
    if (detail === undefined) throw new WorkflowError({ kind: "instance-missing", id })
    return clusterInspectView(detail, args)
  } catch (error) {
    throw failed(error)
  }
}
