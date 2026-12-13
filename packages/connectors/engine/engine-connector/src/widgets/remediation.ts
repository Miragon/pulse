// The prompt carries only ids and facts; the playbook lives in the module instructions, gated by
// the same toolset. A widget never one-clicks a destructive batch.
import type { Count } from "@miragon/pulse-ui"
import type { FixReach } from "./lib/engine-action.js"
import type { HandOff } from "./lib/hand-off.js"

import type { ClusterCounts } from "../view-models.js"

export const UNKNOWN_KEY = "(unknown)"

export interface RemediationCluster extends ClusterCounts {
  activityId: string
  incidentType: string
  processDefinitionKeys: string[]
  representativeMessage: string | null
}

// A capped scan (#335) vouches only for its share: never pass that off as the total. A count a
// Camunda 8 cluster stopped at is a lower bound too.
export function clusterCountFacts(counts: ClusterCounts): {
  incidentCount?: number
  incidentCountAtLeast?: number
} {
  if (counts.incidentCount === null) return { incidentCountAtLeast: counts.scannedIncidentCount }
  return counts.incidentCountAtLeast === true
    ? { incidentCountAtLeast: counts.incidentCount }
    : { incidentCount: counts.incidentCount }
}

/** A cause's count as a figure: exact, else a lower bound (a capped scan's share, a cluster's count). */
export function clusterCountOf(counts: ClusterCounts): Count {
  if (counts.incidentCount === null) return { atLeast: counts.scannedIncidentCount }
  return counts.incidentCountAtLeast === true
    ? { atLeast: counts.incidentCount }
    : counts.incidentCount
}

// Keys come from scanned incidents only; scoping a fix by a capped scan's keys (#335) would hide the rest of the cluster.
export function clusterScanComplete(counts: ClusterCounts): boolean {
  return (
    counts.incidentCount !== null &&
    counts.incidentCountAtLeast !== true &&
    counts.incidentCount <= counts.scannedIncidentCount
  )
}

// One key scopes every call, several only the incident list; an incomplete scan states them as a fact instead.
export function clusterKeyParts(
  counts: ClusterCounts,
  processDefinitionKeys: readonly string[],
): {
  processDefinitionKey?: string
  processDefinitionKeyIn?: readonly string[]
  scannedProcessDefinitionKeys?: readonly string[]
} {
  const keys = processDefinitionKeys.filter((k) => k !== UNKNOWN_KEY)
  if (keys.length === 0) return {}
  if (!clusterScanComplete(counts)) return { scannedProcessDefinitionKeys: keys }
  return keys.length === 1 ? { processDefinitionKey: keys[0] } : { processDefinitionKeyIn: keys }
}

// `engine` is a boot-time enum, so a placeholder would be a refused call. `reach` is what this
// connection can change for the cause (`useFixReach`: its fix, where the retry runs and on a
// cluster takes its type, else a cluster's variable change, after which its incidents are resolved
// in Operate, else nothing; a page writes nothing):
// fail-closed, so an unanswered gate offers the diagnosis that changes nothing, and the caller's
// button says which hand-off it is.
export function remediationHandOff(
  cluster: RemediationCluster,
  engine: string | undefined,
  reach: FixReach,
): HandOff {
  const keys = clusterKeyParts(cluster, cluster.processDefinitionKeys)
  return {
    intent:
      reach === "fix"
        ? "askAi.cluster.fix"
        : reach === "variables"
          ? "askAi.cluster.diagnoseVariables"
          : "askAi.cluster.diagnose",
    ids: {
      engine,
      activityId: cluster.activityId,
      incidentType: cluster.incidentType,
      processDefinitionKey: keys.processDefinitionKey,
      processDefinitionKeyIn: keys.processDefinitionKeyIn,
    },
    facts: {
      ...clusterCountFacts(cluster),
      scannedProcessDefinitionKeys: keys.scannedProcessDefinitionKeys,
    },
    untrusted: [{ label: "sampleMessage", text: cluster.representativeMessage }],
  }
}
