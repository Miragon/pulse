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
 * each element besides. A task waits only where a token runs or an incident holds it, so a tenant
 * where the diagram draws no user task and only its version runs counts 0 without a read.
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
 *
 * A tenant whose versions run nothing is judged by no running version (#941, owner decision of
 * 2026-12-15): its statistics may read no instance (a client without the READ_PROCESS_INSTANCE
 * grant) while the cluster lists its tasks, so it is never 0 without a read. It counts what the
 * cluster lists of the key in it, and the guard judges it as on a diagram and statistics that
 * cannot tell: null where the cluster lists none of its Camunda user tasks while its instances
 * run, by an open incident or an instance with incident its rows or versions show
 * (`troubled`), or a task listed.
 *
 * A status of named processes (`engine_status` with keys, #941 call 2) counts each key so
 * (`readKeyOpenTasks`): its versions in the tenants its rows name, the newest one's diagram where
 * one of them runs, read as `engine_process_stats` reads it, an enrichment judged as a diagram that
 * cannot tell where it failed, so the status of a key says what the key's numbers say, null where
 * they do. A key it lists no process of (a client without the grant to read its definitions, or a
 * key the cluster lacks) counts what the cluster lists of it in every tenant, guarded alike, by an
 * open incident the status scanned of it or a task listed.
 */

import { mapLimit } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  type DefinitionSummary,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  type TenantId,
} from "@miragon/pulse-engine-core"
import { bpmnCamundaUserTaskIds, bpmnTagsById } from "../../lib/bpmn/bpmn-parse.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { VersionRuns } from "../../lib/engine/version-runs.js"
import { byTenant } from "../counted-process.js"
import { countedVersionsIn } from "./counted-versions.js"
import { readVersionStatistics } from "./element-counts.js"
import { kindsOf } from "./element-open-tasks.js"
import { enrichment, type Missed } from "./enrichment.js"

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

/**
 * One tenant's count: the key's process in it, the ids of its versions that run something, and
 * whether an open incident or an instance with incident shows there.
 */
interface TenantScope {
  readonly filter: TaskFilter
  readonly held: readonly string[]
  readonly troubled: boolean
}

/** What may wait in a tenant's running versions: a user task, and a Camunda user task. */
interface Drawn {
  readonly task: boolean
  readonly camunda: boolean
}

/** A tenant of the key, null for the versions of none. */
type Tenant = TenantId | null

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

/**
 * Decision 13 where a Camunda user task may wait: `counted` where the cluster lists one of them,
 * else null where `runs` says one may hold a running token, never a count that leaves them out.
 */
async function guarded(
  runtime: ProcessRuntime,
  filter: TaskFilter,
  counted: TaskCount,
  runs: () => Promise<boolean>,
): Promise<ProcessTasks> {
  if (await listsOne(runtime, filter, counted)) return counted
  return (await runs()) ? null : counted
}

/**
 * The open user tasks `filter` names, judged by no running version: what the cluster lists, null
 * where it lists none of their Camunda user tasks while their instances run, by an open incident
 * (`troubled`) or a task listed.
 */
async function unjudgedTasks(
  runtime: ProcessRuntime,
  filter: TaskFilter,
  troubled: boolean,
): Promise<ProcessTasks> {
  const counted = await runtime.countOpenTasks(filter)
  return guarded(runtime, filter, counted, () => Promise.resolve(troubled || counted.count > 0))
}

/**
 * One tenant's open user tasks: where no version of it runs, as judged by none; else 0 unread where
 * none can wait, null where none are listed while a Camunda user task runs.
 */
async function tenantTasks(
  runtime: ProcessRuntime,
  { filter, held, troubled }: TenantScope,
  diagram: CountedDiagram,
): Promise<ProcessTasks> {
  if (held.length === 0) return unjudgedTasks(runtime, filter, troubled)
  const drawn = drawnOf(diagram, held)
  if (!drawn.task) return NONE
  const counted = await runtime.countOpenTasks(filter)
  if (!drawn.camunda) return counted
  return guarded(runtime, filter, counted, () => runsCamundaTask(runtime, held, diagram.xml))
}

/**
 * The tenants `summaries` span, each with its versions that run something and whether its versions
 * run an instance with incident there or `troubled` shows an open incident or one there. A version's
 * runs carry no open incidents (`VersionRuns`), and none needs them: an open incident of a version
 * makes an instance of it one with incident.
 */
function tenantsOf(
  key: string,
  summaries: readonly VersionRuns[],
  troubled: readonly Tenant[],
): TenantScope[] {
  const tenants = new Map<Tenant, { held: string[]; troubled: boolean }>()
  for (const { definition, running, withIncident } of summaries) {
    const known = tenants.get(definition.tenantId) ?? { held: [], troubled: false }
    tenants.set(definition.tenantId, {
      held: running > 0 ? [...known.held, definition.id] : known.held,
      troubled: known.troubled || withIncident > 0,
    })
  }
  const shown = new Set(troubled)
  const bpmnProcessId = BpmnProcessId(key)
  return [...tenants].map(([tenantId, tenant]) => ({
    filter: { bpmnProcessId, tenantId },
    held: tenant.held,
    troubled: tenant.troubled || shown.has(tenantId),
  }))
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

/**
 * The tenants whose `rows` show an open incident or an instance with incident: a surface's rows of
 * the key beside its versions (the engine screen's list for `engine_process_stats`, the status's
 * rows raised by its scan for `engine_status`).
 */
export function troubledTenantsOf(rows: readonly DefinitionSummary[]): Tenant[] {
  const tenants = rows.flatMap(({ latest, withIncident, incidents }) =>
    withIncident > 0 || incidents > 0 ? [latest.tenantId] : [],
  )
  return [...new Set(tenants)].sort(byTenant)
}

/**
 * What a process's count reads: the call's runtime, the key, its counted versions, the diagram, and
 * the tenants a surface's rows show an open incident or an instance with incident in.
 */
export interface ProcessTasksRead {
  readonly runtime: ProcessRuntime
  readonly key: string
  readonly summaries: readonly VersionRuns[]
  readonly diagram: CountedDiagram
  readonly troubled: readonly Tenant[]
}

/** The open user tasks of the key's process in each tenant `summaries` span, summed. */
export async function readProcessOpenTasks({
  runtime,
  key,
  summaries,
  diagram,
  troubled,
}: ProcessTasksRead): Promise<ProcessTasks> {
  const tenants = tenantsOf(key, summaries, troubled)
  return summed(
    await mapLimit(tenants, COUNTS_AT_ONCE, (tenant) => tenantTasks(runtime, tenant, diagram)),
  )
}

/** A key's open user tasks, and whether every part of them was read (the diagram an enrichment). */
export interface KeyTasks {
  readonly tasks: ProcessTasks
  readonly complete: boolean
}

/**
 * What a status of named processes knows of a key: the tenants its rows name it in, those of them
 * whose rows show an open incident or an instance with incident, and whether it scanned an open
 * incident of it.
 */
export interface KeyScope {
  readonly key: string
  readonly tenants: readonly Tenant[]
  readonly troubled: readonly Tenant[]
  readonly incidents: boolean
}

/**
 * The open user tasks of the key's process in each of `tenants`, as `engine_process_stats` counts
 * them without a tenant, read through the call's `runtime`, the diagram read where a version runs;
 * where it names no tenant, what the cluster lists of the key in every tenant, guarded.
 */
export async function readKeyOpenTasks(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  { key, tenants, troubled, incidents }: KeyScope,
): Promise<KeyTasks> {
  if (tenants.length === 0) {
    const everywhere = { bpmnProcessId: BpmnProcessId(key) }
    return { tasks: await unjudgedTasks(runtime, everywhere, incidents), complete: true }
  }
  const counted = await countedVersionsIn(runtime, key, tenants)
  const missed: Missed = { part: false }
  const { id } = counted.diagram
  const xml =
    counted.held.length === 0 ? null : await enrichment(diagramXmlOf(engine, id, runtime), missed)
  const tasks = await readProcessOpenTasks({
    runtime,
    key,
    summaries: counted.summaries,
    diagram: { id, xml },
    troubled,
  })
  return { tasks, complete: !missed.part }
}
