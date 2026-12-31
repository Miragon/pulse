/**
 * An instance of a Camunda 8 cluster as the cluster's port gives it (cluster-port.ts), in the CLI's
 * own terms: c8-core's `ClusterInspection` over the keys of Camunda 7's instance view, its lists
 * whole, or why none was found or selected, which src/workflow words. Types only.
 */

import type * as core from "@miragon/pulse-c7-core"

/** What `pulse inspect` asks: the instance and the parts beside its waits and incidents. */
export interface ClusterInspectAsk {
  /** An id the cluster could have given (`isInstanceKey`), or the filters that select one. */
  readonly selection: core.Selection
  readonly variables: boolean
  readonly history: boolean
  readonly stacktrace: boolean
}

type StateWord = "ACTIVE" | "SUSPENDED" | "COMPLETED" | "TERMINATED"

/** Where the instance or one it called waits; the fields follow the kind. */
export interface ClusterWait {
  readonly kind: string
  /** The called instance it lies in; absent for the inspected one. */
  readonly processInstanceId?: string
  readonly activityId: string
  readonly activityName?: string
  readonly activityType: null
  readonly attachedTo?: string
  readonly since?: string
  readonly incidentId?: string
  readonly jobId?: string | null
  readonly taskId?: string | null
  readonly assignee?: string
  readonly due?: string
  readonly taskType?: string
  readonly retries?: number
  readonly dueDate?: string
  readonly eventName?: string
  readonly correlationKey?: string
  readonly description?: string
}

interface ClusterIncident {
  readonly id: string
  readonly type: string
  readonly activityId: string
  readonly processInstanceId?: string
  /** The first line of the cluster's message; `stacktrace` holds the whole text. */
  readonly message?: string
  readonly rootCause?: string
  readonly jobId?: string
  readonly since: string
  readonly stacktrace?: readonly string[]
}

interface ClusterChild {
  readonly id: string
  readonly parentId: string
  readonly key: string
  readonly tenantId?: string
  readonly state: StateWord
}

interface ClusterStep {
  readonly activityId: string
  readonly activityName?: string
  readonly activityType: null
  readonly startTime: string
  readonly endTime?: string
  readonly durationMs?: number
  readonly canceled?: true
}

/**
 * The instance in the keys of Camunda 7's view: what only Camunda 7 reads `null` or left out
 * and named in `unread`, and every list the cluster read in part in `truncated`. An ended instance has no
 * `children`.
 */
export interface ClusterInstanceData {
  readonly id: string
  readonly businessKey?: string
  readonly definition: {
    readonly key: string
    readonly version: number
    readonly name?: string
    readonly tenantId?: string
    readonly id: string
  }
  readonly state: StateWord
  readonly startTime?: string
  readonly endTime?: string
  readonly durationMs?: number
  readonly parentId?: string
  readonly rootId?: null
  readonly waitingAt: readonly ClusterWait[]
  readonly incidents: readonly ClusterIncident[]
  readonly children?: readonly ClusterChild[]
  readonly variables?: Readonly<Record<string, unknown>>
  readonly timeline?: readonly ClusterStep[]
  readonly unread: readonly string[]
  readonly truncated?: readonly string[]
}

/** Several instances match, or the instances they called hide whether more do (`unsettled`). */
export interface ClusterAmbiguity {
  readonly kind: "selection-ambiguous"
  readonly candidates: readonly core.Candidate[]
  readonly more: boolean
  readonly unsettled?: "one-of-more" | "newest-all-called"
}

/** Why there is no instance to show. */
export type ClusterRefusal =
  | { readonly kind: "instance-missing"; readonly id: string }
  | { readonly kind: "selection-not-found" }
  | ClusterAmbiguity

export type ClusterInspected =
  { readonly kind: "inspected"; readonly instance: ClusterInstanceData } | ClusterRefusal
