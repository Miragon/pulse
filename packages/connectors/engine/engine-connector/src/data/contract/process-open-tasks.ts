/**
 * A Camunda 8 cluster's open user tasks of a process (`engine_process_stats` on it, #841 U4): one
 * count of the contract's open user tasks (`countOpenTasks`, the Camunda user tasks and, through
 * c8-core's count of their jobs, the job-worker ones, U2) of the key's process in each tenant its
 * counted versions span, the scope its jobs without retries are counted in (job-counts.ts), summed;
 * a lower bound where the cluster stopped counting one. Counted per tenant, not as the elements of
 * `engine_activity_counts` summed (U3, element-open-tasks.ts): a tenant costs its count (two
 * requests, the Camunda user tasks' and the job-worker ones' jobs) and, where a Camunda user task
 * may run and the count is not 0, a search of one row (two more, as it counts the job-worker tasks
 * too); only where the cluster then lists none does it read the running versions' statistics and
 * their diagrams (a cluster's statistics read a version's diagram where an element holds an
 * incident), which the elements would read for each running version whatever is listed, a count at
 * each element besides. It holds what those elements hold, a task waits only where a token runs or
 * an incident holds it, so a tenant whose versions run nothing counts 0 without a read, as does one
 * where the diagram draws no user task and only its version runs.
 *
 * Decision 13, carried from the elements to the process: where a Camunda user task may run (the
 * diagram draws one there, or cannot tell: unread, or a version runs that it does not draw), the
 * cluster must list one of the tenant's tasks, its count's 0 saying it lists none, else one search
 * of one row (`searchOpenTasks`, whose rows are Camunda user tasks alone). Where it lists none, the
 * running versions' element statistics tell whether a Camunda user task runs a token, by the rule
 * U3 judges an element by (`kindsOf`); if one does, the tenant's count is null, never 0 nor the
 * job-worker tasks alone: a client without the READ_USER_TASK grant (8.10 filters silently) or an
 * exporter that lags lists none. A tenant null makes the process null. Every read is primary, as on
 * Camunda 7: a failed one fails the call.
 */

import { mapLimit } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  type TenantId,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import { bpmnCamundaUserTaskIds, bpmnTagsById } from "../../lib/bpmn/bpmn-parse.js"
import { readVersionStatistics } from "./element-counts.js"
import { kindsOf } from "./element-open-tasks.js"

/** Counts read at once, as the jobs without retries are. */
const COUNTS_AT_ONCE = 8

const NONE: TaskCount = { count: 0 }

/** A process's open user tasks: null where they could not be read (decision 13). */
export type ProcessTasks = TaskCount | null

/** The diagram the answer names, the newest counted version's, its XML null where unread. */
interface CountedDiagram {
  readonly id: string
  readonly xml: string | null
}

/** One tenant's count: the key's process in it, and the ids of its versions that run something. */
interface TenantScope {
  readonly filter: TaskFilter
  readonly held: readonly string[]
}

/** What may wait in a tenant's running versions: a user task, and a Camunda user task. */
interface Drawn {
  readonly task: boolean
  readonly camunda: boolean
}

/**
 * What the diagram tells of the versions `held`: where it is read and they are its own version
 * alone, whether it draws a user task and a Camunda user task; else that either may wait.
 */
function drawnOf({ id, xml }: CountedDiagram, held: readonly string[]): Drawn {
  if (xml === null || held.some((version) => version !== id)) return { task: true, camunda: true }
  return {
    task: [...bpmnTagsById(xml).values()].includes("userTask"),
    camunda: bpmnCamundaUserTaskIds(xml).length > 0,
  }
}

/** Whether the cluster lists one of the tasks `counted` counts: a count of none lists none. */
async function listsOne(runtime: ProcessRuntime, filter: TaskFilter, counted: TaskCount) {
  if (counted.count === 0) return false
  const { items } = await runtime.searchOpenTasks(filter, { limit: 1 })
  return items.length > 0
}

/** Whether a Camunda user task runs a token in the versions `held`, judged on the diagram `xml`. */
async function runsCamundaTask(
  runtime: ProcessRuntime,
  held: readonly string[],
  xml: string | null,
): Promise<boolean> {
  const { camunda } = kindsOf(xml)
  const versions = await readVersionStatistics(runtime, held)
  return versions.some(({ statistics }) =>
    statistics.some(({ elementId, active }) => active > 0 && camunda(elementId)),
  )
}

/** One tenant's open user tasks: 0 unread where none can wait, null where none are listed. */
async function tenantTasks(
  runtime: ProcessRuntime,
  { filter, held }: TenantScope,
  diagram: CountedDiagram,
): Promise<ProcessTasks> {
  if (held.length === 0) return NONE
  const drawn = drawnOf(diagram, held)
  if (!drawn.task) return NONE
  const counted = await runtime.countOpenTasks(filter)
  if (!drawn.camunda || (await listsOne(runtime, filter, counted))) return counted
  return (await runsCamundaTask(runtime, held, diagram.xml)) ? null : counted
}

/** The tenants `summaries` span, each with its versions that run something. */
function tenantsOf(key: string, summaries: readonly VersionSummary[]): TenantScope[] {
  const held = new Map<TenantId | null, string[]>()
  for (const { definition, running } of summaries) {
    const known = held.get(definition.tenantId) ?? []
    held.set(definition.tenantId, running > 0 ? [...known, definition.id] : known)
  }
  const bpmnProcessId = BpmnProcessId(key)
  return [...held].map(([tenantId, ids]) => ({ filter: { bpmnProcessId, tenantId }, held: ids }))
}

/** Counts summed: null where one is, a lower bound where one is. */
function summed(counts: readonly ProcessTasks[]): ProcessTasks {
  let count = 0
  let atLeast = false
  for (const counted of counts) {
    if (counted === null) return null
    count += counted.count
    atLeast ||= counted.atLeast === true
  }
  return atLeast ? { count, atLeast: true } : { count }
}

/** What a process's count reads: the call's runtime, the key, its counted versions, the diagram. */
export interface ProcessTasksRead {
  readonly runtime: ProcessRuntime
  readonly key: string
  readonly summaries: readonly VersionSummary[]
  readonly diagram: CountedDiagram
}

/** The open user tasks of the key's process in each tenant `summaries` span, summed. */
export async function readProcessOpenTasks({
  runtime,
  key,
  summaries,
  diagram,
}: ProcessTasksRead): Promise<ProcessTasks> {
  const tenants = tenantsOf(key, summaries)
  return summed(
    await mapLimit(tenants, COUNTS_AT_ONCE, (tenant) => tenantTasks(runtime, tenant, diagram)),
  )
}
