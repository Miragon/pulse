/**
 * The open user tasks of the process flow's "Running" on Camunda 7 (#941, the owner's call 3 of
 * 2026-12-12): each element's, as `engine_activity_counts` counts them (activity-open-tasks.ts),
 * so the column a cluster's flow shows (#841 U3) stands on Camunda 7's too, by the tool's one rule,
 * never a count of its own.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { tenantQuery } from "@miragon/pulse-c7-core"
import { type Camunda7, enrichment, floor, type Reading } from "../lib/engine/floor.js"
import {
  type HeldElements,
  openTaskCountsOf,
  taskElementsOf,
  type TaskScope,
} from "./activity-open-tasks.js"
import type { CockpitProcess } from "./cockpit-process.js"

/**
 * The floor under them, as under the element counts beside them (`readElementCounts`): the counts
 * of a process's runs at the elements counted, so a Refresh within its 30 s reads nothing again.
 */
const openTasksFloor = floor(
  (
    { engine: { client } }: Reading<Camunda7>,
    { runs, counted }: { readonly runs: TaskScope; readonly counted: readonly string[] },
  ): Promise<ReadonlyMap<string, number>> => openTaskCountsOf(client, runs, counted),
  { holds: { answers: 4, callers: 16 } },
)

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
  return enrichment(openTasksFloor({ client }, { runs: runsOf(process), counted }))
}
