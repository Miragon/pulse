/**
 * The model's instance list (`engine_get_screen` with `screen` `instances`, json-forms.ts): a
 * version's list by the instance list feed's builder on its floor (`buildInstanceListData`), and
 * without a version the whole engine's (`buildEngineInstanceListData`), each row naming its
 * version. A Camunda 7 engine counts the list from its history, so where the history misses
 * instances the runtime runs (history level NONE, a cleanup by removal time at start), the model's
 * form names the gap as the search does (`historyGap`, `HistoryGaps.between`), a key the feed
 * leaves out, since the web app's process screen shows it beside the list: the running instances
 * of the version, or of the whole engine, from the definition statistics on their floor
 * (`statistics-floor.ts`), then the history's count of the same, in that order, so an instance
 * started or ended between the two reads names no gap; never the list's own count, whose floor may
 * hold a read from before the statistics. Only a first page a filter does not narrow asks
 * (`HistoryGaps.narrowed`), and only on Camunda 7: a Camunda 8 cluster lists and counts from one
 * store. The gap only adds to the list, so a read of it that failed leaves it out, never a guess;
 * it stands on a floor of its own of 30 s per caller, engine and version, which a failed read
 * never holds.
 */

import { DefinitionId } from "@miragon/pulse-engine-core"
import {
  HistoryGaps,
  type EngineInstanceListData,
  type HistoryGapData,
  type InstanceListData,
} from "@miragon/pulse-screens"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedEngine, RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { readStatistics } from "../statistics-floor.js"
import {
  buildEngineInstanceListData,
  buildInstanceListData,
  type EngineInstanceListRequestData,
  filterOf,
} from "./instance-list-data.js"
import { screenFloor } from "./screen-floor.js"

/** What the model's list takes: the instance list feed's request, its version left out for all. */
export interface InstanceListFormRequest extends EngineInstanceListRequestData {
  readonly definitionId?: string | undefined
}

/** The model's form of an instance list: a version's or the whole engine's, with its gap. */
export type InstanceListFormData = InstanceListData | EngineInstanceListData

const gapFloor = screenFloor<HistoryGapData | null>()

/**
 * The gap of `definitionId`'s history on the Camunda 7 `engine`, of the whole engine without it:
 * null where the history misses nothing or the statistics list no such version.
 */
async function readHistoryGap(
  engine: ResolvedEngine,
  definitionId: string | undefined,
): Promise<HistoryGapData | null> {
  const { rows } = await readStatistics(engine.client)
  const running =
    definitionId === undefined
      ? rows.reduce((total, row) => total + row.instances, 0)
      : rows.find((row) => row.definition.id === definitionId)?.instances
  if (running === undefined) return null
  const counted = await runtimeOf(engine).countInstances(
    definitionId === undefined ? {} : { definitionId: DefinitionId(definitionId) },
  )
  return HistoryGaps.between(running, counted.count, counted.atLeast === true) ?? null
}

/** The gap the list of `request` names on `engine`: none on a later page, a narrowed list, a cluster. */
async function historyGapOf(
  engine: RuntimeEngine,
  request: InstanceListFormRequest,
): Promise<HistoryGapData | undefined> {
  if (!("client" in engine) || request.after !== undefined) return undefined
  if (HistoryGaps.narrowed(filterOf(request))) return undefined
  const { definitionId } = request
  const gap = await gapFloor(engine, { definitionId }, () =>
    readHistoryGap(engine, definitionId),
  ).catch(() => null)
  return gap ?? undefined
}

/** The model's instance list of `request` on `engine`, the history's gap beside it where it has one. */
export async function buildInstanceListForm(
  engine: RuntimeEngine,
  request: InstanceListFormRequest,
): Promise<InstanceListFormData> {
  const { definitionId, ...filtered } = request
  const [list, historyGap] = await Promise.all([
    definitionId === undefined
      ? buildEngineInstanceListData(engine, filtered)
      : buildInstanceListData(engine, { ...request, definitionId }),
    historyGapOf(engine, request),
  ])
  return historyGap === undefined ? list : { ...list, historyGap }
}
