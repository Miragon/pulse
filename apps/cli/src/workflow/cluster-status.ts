/**
 * `pulse status` on a Camunda 8 cluster (#841 L4): the cluster's status as the MCP server's
 * engine_status gives it, c8-core's one builder behind the cluster's port, judged by c7-core's
 * thresholds and their sentence as Camunda 7's status is. The view keeps Camunda 7's keys, `null`
 * for what only Camunda 7 reads (named in `unread`), the lower-bound marks and `truncated`; the
 * engine is the cluster's address (masked), version and latency. Its lists are whole but the
 * incident groups, which `--max-groups` cuts as on Camunda 7, the cut named in `truncated`. It is
 * the state as exported: a cluster's searches lag behind it.
 *
 * `--fail-on` decides on the status; where the cluster lists no process to this client there is
 * none (`null`), and `--fail-on` fails closed, CHECK_FAILED (exit 9, decision 18 of #841), since a
 * check that cannot judge must not pass. `--dry-run` sends nothing and shows the requests no answer
 * shapes, the topology first; what follows from the answers it names in a note.
 */

import * as core from "@miragon/pulse-c7-core"
import type { ClusterPort, ClusterStatusData } from "../engine-port/cluster-port.js"
import { PulseCliError } from "../errors.js"
import type { HttpRequest } from "../http/types.js"
import { maskUrl } from "../output/secrets.js"
import { compact } from "../util.js"
import { checkFailure } from "./findings.js"

/** Incident groups shown and judged by default, as `--max-groups` and Camunda 7's status say. */
const MAX_GROUPS = 10

/** What a `--dry-run` cannot show: the reads whose requests follow from the answers. */
export const FOLLOWING_READS =
  "The other reads of the status follow from the answers: the further pages of the newest open incidents, the versions they name, each process's jobs without retries, the open user tasks and, past 10,000 processes, the count of the open incidents."

export interface ClusterStatusOptions {
  /** BPMN process ids to look at; empty for the whole cluster. */
  readonly keys: readonly string[]
  readonly maxGroups?: number
  readonly failOn?: core.Severity
  readonly dryRun: boolean
  /** The REST root, shown masked unless `showSecrets`. */
  readonly engine: { readonly url: string; readonly showSecrets: boolean }
}

export interface ClusterStatusView extends Omit<ClusterStatusData, "engine"> {
  readonly engine: { readonly url: string; readonly version: string; readonly latencyMs: number }
}

/** What `pulse status` produced on a cluster: its view, or the requests of a `--dry-run`. */
export type ClusterResult<V> =
  | { readonly kind: "view"; readonly view: V; readonly failure?: PulseCliError }
  | {
      readonly kind: "dry-run"
      readonly requests: readonly HttpRequest[]
      /** Printed to stderr as `Note: <note>`. */
      readonly notes: readonly string[]
    }

/** CHECK_FAILED when the status reaches the `--fail-on` level, or where there is no status. */
export function clusterCheckFailure(
  view: Pick<ClusterStatusView, "status" | "findings">,
  failOn: core.Severity | undefined,
): PulseCliError | undefined {
  if (failOn === undefined) return undefined
  if (view.status !== null) return checkFailure(view.status, view.findings, failOn)
  return new PulseCliError(
    "CHECK_FAILED",
    `The cluster lists no process to this login, so it has no status to check against --fail-on ${failOn}`,
    {
      hint: "Deploy a process, or give the user or client pulse signs in with READ_PROCESS_DEFINITION and READ_PROCESS_INSTANCE on the resource PROCESS_DEFINITION: without them the cluster answers with empty lists. A person's login reads with the user's authorizations only where the cluster takes its token as the user's, which `pulse guide auth` explains.",
      data: { status: null, findings: [] },
    },
  )
}

/** The incident groups `maxGroups` shows, the cut named after the status's own. */
function cutGroups(data: ClusterStatusData, maxGroups: number) {
  const notes = [...(data.truncated ?? [])]
  const groups = data.incidents.length
  if (groups > maxGroups) notes.push(`incident groups: ${maxGroups} of ${groups} shown`)
  return {
    incidents: data.incidents.slice(0, maxGroups),
    ...(notes.length > 0 ? { truncated: notes } : {}),
  }
}

export async function clusterStatus(
  cluster: ClusterPort,
  options: ClusterStatusOptions,
): Promise<ClusterResult<ClusterStatusView>> {
  const maxGroups = options.maxGroups ?? MAX_GROUPS
  const ask = {
    keys: options.keys,
    thresholds: core.DEFAULT_VERDICT_THRESHOLDS,
    criticalRule: core.criticalIncidentsRule,
    maxGroups,
  }
  if (options.dryRun) {
    return {
      kind: "dry-run",
      requests: await cluster.statusRequests(ask),
      notes: [FOLLOWING_READS],
    }
  }
  const data = await cluster.status(ask)
  const view: ClusterStatusView = {
    ...data,
    engine: { url: maskUrl(options.engine.url, options.engine.showSecrets), ...data.engine },
    ...cutGroups(data, maxGroups),
  }
  return {
    kind: "view",
    view,
    ...compact({ failure: clusterCheckFailure(view, options.failOn) }),
  }
}
