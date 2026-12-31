/**
 * `pulse inspect` on a Camunda 8 cluster: option values → the options of src/workflow's cluster
 * inspection, the read-only guard, then the instance and its output. Every option of the command
 * means something there: the id is the instance's key, `--process-definition-key` a BPMN process id
 * and `--stacktrace` the whole text of an incident.
 */

import { clusterInstanceText } from "../../workflow/cluster-inspect-text.js"
import { clusterInspect } from "../../workflow/cluster-inspect.js"
import { type ClusterRun, emitClusterResult, guardRead } from "./cluster-run.js"
import { selectionOf } from "./values.js"

export async function runClusterInspect(run: ClusterRun): Promise<void> {
  const { flags } = run.values
  guardRead(run)
  const options = {
    variables: flags.variables !== false,
    history: flags.history === true,
    stacktrace: flags.stacktrace === true,
    dryRun: run.session.globals.dryRun,
  }
  const selection = selectionOf(run.values, run.context.state.argv)
  const result = await clusterInspect(run.cluster, selection, options)
  await emitClusterResult(run, result, clusterInstanceText)
}
