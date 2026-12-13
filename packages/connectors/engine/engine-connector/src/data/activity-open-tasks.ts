/**
 * The open user tasks of `engine_activity_counts`: per element that holds a token where tasks can
 * wait (`taskElementsOf`), the open tasks and the oldest's creation, summed over the scopes the
 * counts read (a version's, the key's runs, or a version number's in each tenant that has it). The
 * process flow's "Running" counts its process's by the same rule (`openTaskCountsOf`), without the
 * oldest, which it does not show (#941). A Camunda 8 cluster counts its own through the engine
 * contract (contract/element-open-tasks.ts) and sums them by the same rule (`summed`), its lower
 * bounds and unknown oldest with them.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { getTasks, getTasksCount } from "@miragon/pulse-c7-client/sdk"
import { earliestEngineDate, mapLimit, PARALLEL } from "@miragon/pulse-c7-core"
import { bpmnActivityIds, bpmnUserTaskIds } from "../lib/bpmn/bpmn-parse.js"
import { countOf, rowsOf } from "./engine-reads.js"

/** The runs whose tasks count: a version's, or the key's of the runs a scope counts. */
export type TaskScope = Record<string, string | boolean>

export interface OpenTasks {
  count: number
  oldest: string | null
  /** Set where `count` is a lower bound: a Camunda 8 cluster stopped counting. */
  atLeast?: true
  /**
   * Set where the oldest of the tasks counted is unknown: a Camunda 8 cluster counts job-worker
   * user tasks its task search does not list, so the oldest it lists may not be theirs.
   */
  oldestUnknown?: true
}

/**
 * Whether open tasks can wait at `activityId` by the diagram's own version: a user task of the
 * diagram, or an element the diagram cannot tell (unread, or only another version has it).
 */
function mayHoldTasks(xml: string | null): (activityId: string) => boolean {
  if (xml === null) return () => true
  const userTasks = new Set(bpmnUserTaskIds(xml))
  const drawn = new Set(bpmnActivityIds(xml))
  return (activityId) => userTasks.has(activityId) || !drawn.has(activityId)
}

/** The diagram the counts are summed onto: its version's id, and its XML (null where unread). */
export interface TaskDiagram {
  readonly id: string
  readonly xml: string | null
}

/**
 * What each element holds, and the versions whose tokens lie there
 * (`readElementCountsWithHolders`).
 */
export interface HeldElements {
  readonly counts: ReadonlyMap<string, { readonly active: number; readonly incidents: number }>
  readonly holders: ReadonlyMap<string, readonly string[]>
}

/**
 * The elements whose open tasks are read, of `held` summed onto `diagram`: those with a token,
 * running or held by a root incident raised there (a custom incident leaves its task open, as a
 * cluster counts it), where tasks can wait. The diagram tells that of its own version's tokens
 * (`mayHoldTasks`); another version's it cannot tell, since a redeploy may give an id another type
 * (a user task in one version, a service task in the next), so an element where they lie is read
 * too, and its count, never the diagram, says whether tasks wait there. Every other element holds
 * none, counted 0 without a read.
 */
export function taskElementsOf(held: HeldElements, diagram: TaskDiagram): string[] {
  const tasksAt = mayHoldTasks(diagram.xml)
  const elsewhere = (id: string) =>
    (held.holders.get(id) ?? []).some((version) => version !== diagram.id)
  return [...held.counts].flatMap(([id, counts]) =>
    counts.active + counts.incidents > 0 && (tasksAt(id) || elsewhere(id)) ? [id] : [],
  )
}

/** The query of the open tasks at `activityId` in `scope`. */
const tasksQuery = (scope: TaskScope, activityId: string): TaskScope => ({
  ...scope,
  taskDefinitionKey: activityId,
})

/** How many open tasks wait at `activityId` in `scope`: the one count of both readers. */
function countOpenTasksAt(client: Client, scope: TaskScope, activityId: string): Promise<number> {
  return getTasksCount({ client, query: tasksQuery(scope, activityId) }).then(countOf)
}

/** The open tasks at `activityId` in `scope`: their count, and the oldest's creation where any. */
async function openTasksAt(
  client: Client,
  scope: TaskScope,
  activityId: string,
): Promise<OpenTasks> {
  const query = tasksQuery(scope, activityId)
  const count = await countOpenTasksAt(client, scope, activityId)
  if (count === 0) return { count, oldest: null }
  const [oldest] = rowsOf<{ created?: string | null }>(
    await getTasks({
      client,
      query: { ...query, sortBy: "created", sortOrder: "asc", maxResults: 1 },
    }),
  )
  return { count, oldest: oldest?.created ?? null }
}

/**
 * Two scopes' open tasks as one: their counts summed, the older of their oldest, a lower bound or
 * an unknown oldest where either is one (Camunda 7 sets neither).
 */
export function summed(known: OpenTasks | undefined, open: OpenTasks): OpenTasks {
  if (known === undefined) return open
  const atLeast = known.atLeast === true || open.atLeast === true
  const oldestUnknown = known.oldestUnknown === true || open.oldestUnknown === true
  return {
    count: known.count + open.count,
    oldest: earliestEngineDate([known.oldest, open.oldest]),
    ...(atLeast ? { atLeast } : {}),
    ...(oldestUnknown ? { oldestUnknown } : {}),
  }
}

/** The open tasks at each of `elements`, summed over `scopes`, `PARALLEL` reads at a time. */
export async function openTasksOf(
  client: Client,
  scopes: readonly TaskScope[],
  elements: readonly string[],
): Promise<Map<string, OpenTasks>> {
  const pairs = elements.flatMap((id) => scopes.map((scope) => ({ id, scope })))
  const read = await mapLimit(pairs, PARALLEL, async ({ id, scope }) => ({
    id,
    open: await openTasksAt(client, scope, id),
  }))
  const tasks = new Map<string, OpenTasks>()
  for (const { id, open } of read) tasks.set(id, summed(tasks.get(id), open))
  return tasks
}

/**
 * The open tasks at each of `elements` in `scope`, counted alone, `PARALLEL` reads at a time: the
 * process flow's, whose column shows no oldest.
 */
export async function openTaskCountsOf(
  client: Client,
  scope: TaskScope,
  elements: readonly string[],
): Promise<Map<string, number>> {
  const read = await mapLimit(elements, PARALLEL, async (id) => ({
    id,
    count: await countOpenTasksAt(client, scope, id),
  }))
  return new Map(read.map(({ id, count }) => [id, count]))
}
