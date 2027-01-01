/**
 * `pulse inspect` on a Camunda 8 cluster (#963): where an instance waits and why, by c8-core's one
 * selection and one view behind the cluster's port, as the MCP server's
 * engine_inspect_process_instance gives them. The view keeps Camunda 7's keys, `null` or left out
 * for what only Camunda 7 reads (named in `unread`), its lists whole but for the cluster's own caps
 * (named in `truncated`). It is the state as exported: a cluster's searches lag behind it.
 *
 * An id that no cluster gives is a usage error before anything is sent, on `--dry-run` too. `next`
 * holds only a command that runs on a cluster: the path of an ended instance. `--dry-run` sends
 * nothing and shows the requests no answer shapes; what follows from the answers it names in a note.
 */

import type { Waited } from "@miragon/pulse-c7-core"
import type { ClusterInspectAsk, ClusterInstanceData } from "../engine-port/cluster-inspection.js"
import type { ClusterPort } from "../engine-port/cluster-port.js"
import { clusterRefusal, foreignInstanceId } from "./cluster-error-text.js"
import type { ClusterResult } from "./cluster-status.js"
import { nextCommand } from "./next-text.js"
import { checkSelection, type Selection } from "./select.js"

/** What a `--dry-run` cannot show: the reads whose requests follow from the answers. */
export const FOLLOWING_INSPECTION =
  "The other reads of the inspection follow from the answers: with filters the instance they select, then the instances it called, and of each its active elements, jobs, user tasks and message subscriptions (for any other wait the diagram of its definition), then the path, the variables and the open incidents."

export interface ClusterInspectOptions extends Omit<ClusterInspectAsk, "selection"> {
  readonly dryRun: boolean
}

export interface ClusterInstanceView extends ClusterInstanceData {
  readonly next: readonly string[]
  /** What `pulse wait` waited for, once it held. */
  readonly waited?: Waited
}

/** The next steps a cluster serves: the path of an ended instance, where it is not shown. */
function nextOf({ id, state, timeline }: ClusterInstanceData): string[] {
  const runs = state === "ACTIVE" || state === "SUSPENDED"
  if (runs || timeline !== undefined) return []
  return [nextCommand({ action: "inspectHistory", processInstanceId: id })]
}

/** The view of `instance` with its next steps. */
export function clusterView(instance: ClusterInstanceData): ClusterInstanceView {
  return { ...instance, next: nextOf(instance) }
}

export async function clusterInspect(
  cluster: ClusterPort,
  selection: Selection,
  { dryRun, ...parts }: ClusterInspectOptions,
): Promise<ClusterResult<ClusterInstanceView>> {
  checkSelection(selection)
  const { id } = selection
  if (id !== undefined && !cluster.isInstanceKey(id)) throw foreignInstanceId(id)
  const ask = { ...parts, selection }
  if (dryRun) {
    return {
      kind: "dry-run",
      requests: await cluster.inspectRequests(ask),
      notes: [FOLLOWING_INSPECTION],
    }
  }
  const inspected = await cluster.inspect(ask)
  if (inspected.kind !== "inspected") throw clusterRefusal(inspected, selection)
  return { kind: "view", view: clusterView(inspected.instance) }
}
