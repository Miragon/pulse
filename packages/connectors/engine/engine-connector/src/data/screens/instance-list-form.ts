/**
 * The model's instance list (`engine_get_screen` with `screen` `instances`, json-forms.ts): a
 * version's list by the instance list feed's builder on its floor (`buildInstanceListData`), and
 * without a version the whole engine's (`buildEngineInstanceListData`) or a process's across its
 * versions in its tenant (`buildProcessInstanceListData`, #767 B7), each row naming its
 * version. A Camunda 7 engine counts the list from its history, so where the history misses
 * instances the runtime runs (history level NONE, a cleanup by removal time at start), the model's
 * form names the gap as the search does (`historyGap`, `HistoryGaps.between`), a key the feed
 * leaves out, since the web app's process screen shows it beside the list: the running instances
 * of the version or the whole engine from the definition statistics on their floor
 * (`statistics-floor.ts`), of the process in its tenant from the runtime's count of its runs in
 * that tenant (`countRunningInstances`, as the process detail counts them), then the history's
 * count of the same, in that order, so an instance started or ended between the two reads names no
 * gap; never the list's own count, whose floor may hold a read from before the statistics. A
 * process's runs are its tenant's by the tenant both the runtime and the history give a run, which
 * on Camunda 7 is its version's but where a tenant id provider gives a run of a shared definition
 * one of its own; the statistics count such a run under its version's tenant, so they would name
 * a gap the history does not have. Only a first page a filter does not narrow asks
 * (`HistoryGaps.narrowed`), and only on Camunda 7: a Camunda 8 cluster lists and counts from one
 * store. The gap only adds to the list, so a read of it that failed leaves it out, never a guess;
 * it stands on a floor of its own of 30 s per caller, engine and version or process, which a
 * failed read never holds and which goes with the statistics it was judged by. The form is as old
 * as that read too, one that found no gap among them. A process's gap is read once its list named
 * the tenant it reads.
 */

import { type DefinitionStatisticsRow, tenantQuery } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  DefinitionId,
  TenantId,
  type InstanceFilter,
} from "@miragon/pulse-engine-core"
import {
  HistoryGaps,
  type EngineInstanceListData,
  type HistoryGapData,
  type InstanceListData,
  type ProcessInstanceListData,
} from "@miragon/pulse-screens"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedEngine, RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { countRunningInstances } from "../process-incidents-data.js"
import { readStatistics } from "../statistics-floor.js"
import {
  buildEngineInstanceListData,
  buildInstanceListData,
  buildProcessInstanceListData,
  type EngineInstanceListRequestData,
  filterOf,
} from "./instance-list-data.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the model's list takes: the instance list feed's request, its version left out for all, or
 * in its place a process by its key and its tenant.
 */
export interface InstanceListFormRequest extends EngineInstanceListRequestData {
  readonly definitionId?: string | undefined
  readonly process?: string | undefined
  readonly tenantId?: string | undefined
}

/** The model's form of an instance list: a version's, a process's or the whole engine's, with its gap. */
export type InstanceListFormData =
  InstanceListData | EngineInstanceListData | ProcessInstanceListData

/** What a gap counts: a version, a process in its tenant, or the whole engine (all undefined). */
interface GapScope {
  readonly definitionId?: string | undefined
  readonly process?: string | undefined
  readonly tenantId?: string | null | undefined
}

const gapFloor = screenFloor<HistoryGapData | null>()

/** The statistics rows of `definitionId`'s version, every row for the whole engine. */
function rowsOf(rows: readonly DefinitionStatisticsRow[], definitionId: string | undefined) {
  return definitionId === undefined
    ? rows
    : rows.filter((row) => row.definition.id === definitionId)
}

/**
 * The running instances `scope` counts on the Camunda 7 `engine`: a process's runs in its tenant
 * by the runtime's count, a version's or the whole engine's by the definition statistics;
 * undefined for a version the statistics do not list.
 */
async function runningOf(engine: ResolvedEngine, scope: GapScope): Promise<number | undefined> {
  const { definitionId, process, tenantId } = scope
  if (process !== undefined) {
    return countRunningInstances(engine.client, process, tenantQuery(tenantId ?? null))
  }
  const { rows } = await readStatistics(engine.client)
  const scoped = rowsOf(rows, definitionId)
  if (scoped.length === 0 && definitionId !== undefined) return undefined
  return scoped.reduce((total, row) => total + row.instances, 0)
}

/** The contract's filter of the instances `scope` counts. */
function filterOfGap({ definitionId, process, tenantId }: GapScope): InstanceFilter {
  if (definitionId !== undefined) return { definitionId: DefinitionId(definitionId) }
  if (process === undefined) return {}
  const tenant = tenantId === undefined || tenantId === null ? null : TenantId(tenantId)
  return { bpmnProcessId: BpmnProcessId(process), tenantId: tenant }
}

/**
 * The gap of `scope`'s history on the Camunda 7 `engine`: null where the history misses nothing or
 * the statistics list no such version.
 */
async function readHistoryGap(
  engine: ResolvedEngine,
  scope: GapScope,
): Promise<HistoryGapData | null> {
  const running = await runningOf(engine, scope)
  if (running === undefined) return null
  const counted = await runtimeOf(engine).countInstances(filterOfGap(scope))
  return HistoryGaps.between(running, counted.count, counted.atLeast === true) ?? null
}

/** The gap the list of `request` names on `engine`: none on a later page, a narrowed list, a cluster. */
async function historyGapOf(
  engine: RuntimeEngine,
  request: InstanceListFormRequest,
  scope: GapScope,
): Promise<HistoryGapData | undefined> {
  if (!("client" in engine) || request.after !== undefined) return undefined
  if (HistoryGaps.narrowed(filterOf(request))) return undefined
  const gap = await gapFloor(engine, scope, () => readHistoryGap(engine, scope)).catch(() => null)
  return gap ?? undefined
}

/**
 * The list of a process across its versions in its tenant, its gap read once the list named the
 * tenant it reads.
 */
async function processListForm(
  engine: RuntimeEngine,
  request: InstanceListFormRequest,
  process: string,
): Promise<InstanceListFormData> {
  const { scope, element, businessKey, variables, after, tenantId } = request
  const filtered = { scope, element, businessKey, variables, after }
  const list = await buildProcessInstanceListData(engine, { ...filtered, process, tenantId })
  const listed = { process, tenantId: list.process.tenantId ?? null }
  const historyGap = await historyGapOf(engine, request, listed)
  return historyGap === undefined ? list : { ...list, historyGap }
}

/** The model's instance list of `request` on `engine`, the history's gap beside it where it has one. */
export async function buildInstanceListForm(
  engine: RuntimeEngine,
  request: InstanceListFormRequest,
): Promise<InstanceListFormData> {
  if (request.process !== undefined) return processListForm(engine, request, request.process)
  const { definitionId, scope, element, businessKey, variables, after } = request
  const filtered = { scope, element, businessKey, variables, after }
  const [list, historyGap] = await Promise.all([
    definitionId === undefined
      ? buildEngineInstanceListData(engine, filtered)
      : buildInstanceListData(engine, { definitionId, ...filtered }),
    historyGapOf(engine, request, { definitionId }),
  ])
  return historyGap === undefined ? list : { ...list, historyGap }
}
