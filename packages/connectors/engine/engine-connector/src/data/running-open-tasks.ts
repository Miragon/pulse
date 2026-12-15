/**
 * The open user tasks of the process flow's "Running" on Camunda 7 (#941, the owner's call 3 of
 * 2026-12-12): each element's, as `engine_activity_counts` counts them (activity-open-tasks.ts),
 * so the column a cluster's flow shows (#841 U3) stands on Camunda 7's too, by the tool's one rule,
 * never a count of its own.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { tenantQuery } from "@miragon/pulse-c7-core"
import { createCallerCache } from "../lib/engine/per-engine.js"
import {
  type HeldElements,
  openTaskCountsOf,
  taskElementsOf,
  type TaskScope,
} from "./activity-open-tasks.js"
import type { CockpitProcess } from "./cockpit-process.js"
import { optional } from "./engine-reads.js"
import { SCREEN_FLOOR_MS } from "./screens/screen-floor.js"

/** Processes a caller keeps the counts of per engine; past it the least recently read one's go. */
const PROCESSES_PER_CALLER = 4

/** Callers whose counts an engine keeps; past it the least recently active caller's go. */
const CALLERS_PER_ENGINE = 16

/**
 * The floor under them, as under the element counts beside them (`readElementCounts`): a caller's
 * same counts (the process's runs, the elements counted) within SCREEN_FLOOR_MS (30 s) get the
 * counts read before, so a Refresh within it reads nothing again, and a write to the engine drops
 * every caller's (`dropOnWrite`), so the counts a write changed are read anew. Per engine client
 * and caller, at most CALLERS_PER_ENGINE × PROCESSES_PER_CALLER (64) answers; a failed read is not
 * kept.
 */
const openTasksFloor = createCallerCache<ReadonlyMap<string, number>>({
  maxEntries: PROCESSES_PER_CALLER,
  maxCallers: CALLERS_PER_ENGINE,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  dropOnWrite: true,
})

/** The process's runs: its key's where it is alone, else its key's in its tenant. */
function runsOf(process: CockpitProcess): TaskScope {
  return {
    processDefinitionKey: process.key,
    ...(process.alone ? {} : tenantQuery(process.tenantId)),
  }
}

/**
 * The open user tasks at the process's elements (`elements`, its versions' counts summed, with the
 * versions whose tokens lie at each), by the tool's rule: one count in the process's runs at each
 * element that holds a token where tasks can wait (`taskElementsOf`, which the latest version's
 * diagram `xml` tells of its own tokens, never of another version's), every other element none
 * without a read. An ENRICHMENT, on its floor: where a count fails, null for every element, the
 * view's other counts as read.
 */
export async function readRunningOpenTasks(
  client: Client,
  process: CockpitProcess,
  elements: HeldElements,
  xml: string | null,
): Promise<ReadonlyMap<string, number> | null> {
  const diagram = { id: process.latest.id, xml }
  const counted = taskElementsOf(elements, diagram).sort((a, b) => a.localeCompare(b, "en"))
  if (counted.length === 0) return new Map()
  const runs = runsOf(process)
  const id = JSON.stringify([runs, counted])
  return optional(openTasksFloor(client, id, () => openTaskCountsOf(client, runs, counted)))
}
