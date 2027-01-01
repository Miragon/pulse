/**
 * `pulse wait` on a Camunda 8 cluster: option values → the options of src/workflow's cluster wait,
 * the read-only guard, then the wait and its output. What only Camunda 7 serves (`--batch`,
 * `--execute-jobs`, the conditions `idle` and `task`) is a usage error before anything is sent.
 */

import { clusterInstanceText } from "../../workflow/cluster-inspect-text.js"
import {
  clusterCondition,
  nothingToWaitFor,
  onlyOnCamunda7,
} from "../../workflow/cluster-wait-text.js"
import { clusterWait } from "../../workflow/cluster-wait.js"
import { clockOf } from "./clock.js"
import { type ClusterRun, emitClusterResult, guardRead } from "./cluster-run.js"
import { given, type Flags, occurrencesOf, selectionOf, waitTimeout } from "./values.js"

const CAMUNDA_7_OPTIONS = ["batch", "execute-jobs"]

function conditionsOf(flags: Flags) {
  const foreign = CAMUNDA_7_OPTIONS.filter((name) => given(flags, name)).map((name) => `--${name}`)
  if (foreign.length > 0) throw onlyOnCamunda7(foreign)
  const until = occurrencesOf(flags, "until").map(clusterCondition)
  if (until.length === 0) throw nothingToWaitFor()
  return until
}

export async function runClusterWait(run: ClusterRun): Promise<void> {
  const { context, values, cluster, session } = run
  const { flags } = values
  const options = {
    until: conditionsOf(flags),
    failOnIncident: flags["fail-on-incident"] !== false,
    timeoutMs: waitTimeout(flags),
    selection: selectionOf(values, context.state.argv),
    variables: flags.variables !== false,
    dryRun: session.globals.dryRun,
  }
  guardRead(run)
  const result = await clusterWait({ cluster, ...clockOf(context.runtime) }, options)
  await emitClusterResult(run, result, clusterInstanceText)
}
