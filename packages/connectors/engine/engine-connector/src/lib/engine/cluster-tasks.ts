/**
 * A Camunda 8 cluster's open user tasks as decision 13 of #841 guards them, whose one home is
 * c8-core's `ProcessTasks` (#941, owner decision of 2026-12-15), so the server's
 * `engine_process_stats`, `engine_status` of named keys and `engine_activity_counts` and the CLI's
 * `pulse status` judge them by the same rule: what a diagram tells of an element (`taskKindsOf`, a
 * user task may wait where it draws one or names no element, a Camunda user task where it draws
 * one with `zeebe:userTask` or names no element), a process's count per tenant, null where the
 * cluster lists none of a tenant's Camunda user tasks while one may hold a running token, never 0
 * nor the job-worker tasks alone, and a named key's as the status names it. Of the engine module's
 * shipped code only src/lib/engine imports c8-core, so the data builders count through here and
 * hand it the server's own reads: the call's runtime, the counted versions and the diagram through
 * the one XML cache.
 */

import {
  type CountedDiagram,
  type NamedProcess,
  type ProcessTaskCount,
  type ProcessTaskReads,
  ProcessTasks,
  type TaskKinds,
} from "@miragon/pulse-c8-core"
import type { DefinitionSummary, ProcessRuntime, TenantId } from "@miragon/pulse-engine-core"
import type { VersionRuns } from "./version-runs.js"

export type { NamedProcess, ProcessTaskCount, ProcessTaskReads, TaskKinds }

/** What a process's count reads: the key, its versions, their diagram, the troubled tenants. */
export interface ProcessTasksAsk {
  readonly key: string
  readonly summaries: readonly VersionRuns[]
  readonly diagram: CountedDiagram
  /** The tenants whose rows of the key show an open incident or an instance with incident. */
  readonly troubled: readonly (TenantId | null)[]
}

/** What the diagram `xml` (null where unread) tells of each element: what may wait there. */
export function taskKindsOf(xml: string | null): TaskKinds {
  return ProcessTasks.kinds(xml)
}

/** The tenants whose `rows` show an open incident or an instance with incident, once each. */
export function troubledTenantsOf(rows: readonly DefinitionSummary[]): (TenantId | null)[] {
  return ProcessTasks.troubledTenants(rows)
}

/** The open user tasks of the key's process in each tenant its versions span, summed. */
export function processOpenTasks(
  runtime: ProcessRuntime,
  ask: ProcessTasksAsk,
): Promise<ProcessTaskCount> {
  return ProcessTasks.of(runtime, ask)
}

/** The open user tasks of a process a status names, over the surface's reads. */
export function namedOpenTasks(
  reads: ProcessTaskReads,
  named: NamedProcess,
): Promise<ProcessTaskCount> {
  return ProcessTasks.ofNamed(reads, named)
}
