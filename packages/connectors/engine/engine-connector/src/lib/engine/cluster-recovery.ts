import { IncidentTypes } from "@miragon/pulse-c8-core"
import type { ContractRetryRecovery } from "../../view-models.js"

/** What the rule reads of a cluster's incident: its type and whether it names its job. */
interface ClusterIncident {
  readonly type: string
  readonly job?: { readonly id: string } | undefined
}

/**
 * The incident types a cluster's retry takes, by c8-core's rule (`IncidentTypes.retried`): the
 * gate feed hands them to the widgets (`engine_widget_actions_data`'s `clusterRetryTypes`), which
 * plan a fix of a cause only where the retry takes its type, as its rows offer Retry.
 */
export const CLUSTER_RETRIED_TYPES: readonly string[] = IncidentTypes.WORDS.filter((type) =>
  IncidentTypes.retried(type),
)

/**
 * A cluster incident's remedy in the cockpit (#842 S6): the contract's retry where c8-core's rule
 * says the retry takes it (`IncidentTypes.retried`: a job that ran out of retries, which the
 * incident names), the rule `C8Commands.retryIncident` and the editors' Retry read too; none for any
 * other, which is fixed at its cause and resolved in Operate. Whether the cluster takes writes, the
 * gate feed says (`engine_widget_actions_data`).
 */
export function clusterRecovery(incident: ClusterIncident): ContractRetryRecovery | null {
  return IncidentTypes.retried(incident.type) && incident.job !== undefined
    ? { action: "retry-incident" }
    : null
}
