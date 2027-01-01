/**
 * A wait for an instance of a Camunda 8 cluster as the cluster's port gives it (cluster-port.ts),
 * in the CLI's own terms: c8-core's `InstanceWatch`, one look at the instance at a time, which
 * src/workflow repeats and words. Types only.
 */

import type * as core from "@miragon/pulse-c7-core"
import type { ClusterRefusal } from "./cluster-inspection.js"

/** What a cluster can tell of an instance: the conditions of Camunda 7 that lag only delays. */
export type ClusterCondition =
  { readonly kind: "ended" | "incident" } | { readonly kind: "activity"; readonly id: string }

export interface ClusterWaitAsk {
  /** An id the cluster could have given (`isInstanceKey`), or the filters that select one. */
  readonly selection: core.Selection
  readonly until: readonly ClusterCondition[]
  readonly failOnIncident: boolean
}

/** What a look found; `truncated` where the instance called more than a look reads. */
export type ClusterWaitOutcome =
  | { readonly kind: "held"; readonly id: string; readonly until: ClusterCondition }
  | { readonly kind: "incident"; readonly id: string }
  | {
      readonly kind: "ended"
      readonly id: string
      readonly state: string
      readonly truncated: boolean
    }
  | { readonly kind: "pending"; readonly id: string; readonly truncated: boolean }
  | ClusterUnknownElements
  | ClusterRefusal

/** Activities asked for that no process of the instance has, and what those have. */
export interface ClusterUnknownElements {
  readonly kind: "elements-unknown"
  readonly unknown: readonly string[]
  readonly elementIds: readonly string[]
  readonly bpmnProcessIds: readonly string[]
}

/**
 * One look. `settled` is false for a pending wait and for an outcome that the lag of the cluster's
 * export can fake until it was shown for 10 s; at the deadline that outcome counts as it is.
 */
export interface ClusterLook {
  readonly settled: boolean
  readonly outcome: ClusterWaitOutcome
}

export interface ClusterWatch {
  look(): Promise<ClusterLook>
}
