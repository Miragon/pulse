/**
 * `pulse status` on a Camunda 8 cluster: option values → the options of src/workflow's cluster
 * status, the read-only guard, then the status and its output. `--process-definition-key` names
 * BPMN process ids; `--stale-after` is a usage error, since it times the overdue jobs and waiting
 * external tasks of a Camunda 7 engine, which a cluster has no read for.
 */

import { usageError } from "../../errors.js"
import { clusterStatusText } from "../../workflow/cluster-status-text.js"
import { clusterStatus } from "../../workflow/cluster-status.js"
import { compact } from "../../util.js"
import { type ClusterRun, emitClusterResult, guardRead } from "./cluster-run.js"
import { choice, given, integer, list } from "./values.js"

export async function runClusterStatus(run: ClusterRun): Promise<void> {
  const { flags } = run.values
  if (given(flags, "stale-after")) {
    throw usageError(
      "--stale-after reads no Camunda 8 cluster",
      "It times the overdue jobs and the waiting external tasks of a Camunda 7 engine; leave it out on a cluster.",
    )
  }
  const options = {
    keys: list(flags, "process-definition-key"),
    ...compact({
      maxGroups: integer(flags, "max-groups", { min: 1, max: 100 }),
      failOn: choice(flags, "fail-on", ["warning", "critical"] as const),
    }),
    dryRun: run.session.globals.dryRun,
    engine: { url: run.session.config.url, showSecrets: run.session.globals.showSecrets },
  }
  guardRead(run)
  await emitClusterResult(run, await clusterStatus(run.cluster, options), clusterStatusText)
}
