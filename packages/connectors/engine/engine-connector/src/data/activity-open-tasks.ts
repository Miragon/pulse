/**
 * The open user tasks of `engine_activity_counts`: per element that holds a token where tasks can
 * wait, the open tasks and the oldest's creation, summed over the scopes the counts read (a
 * version's, the key's runs, or a version number's in each tenant that has it).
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
}

/**
 * Whether open tasks can wait at `activityId`: a user task of the diagram, or an element the
 * diagram cannot tell (unread, or only another version has it).
 */
export function mayHoldTasks(xml: string | null): (activityId: string) => boolean {
  if (xml === null) return () => true
  const userTasks = new Set(bpmnUserTaskIds(xml))
  const drawn = new Set(bpmnActivityIds(xml))
  return (activityId) => userTasks.has(activityId) || !drawn.has(activityId)
}

/** The open tasks at `activityId` in `scope`: their count, and the oldest's creation where any. */
async function openTasksAt(
  client: Client,
  scope: TaskScope,
  activityId: string,
): Promise<OpenTasks> {
  const query = { ...scope, taskDefinitionKey: activityId }
  const count = await getTasksCount({ client, query }).then(countOf)
  if (count === 0) return { count, oldest: null }
  const [oldest] = rowsOf<{ created?: string | null }>(
    await getTasks({
      client,
      query: { ...query, sortBy: "created", sortOrder: "asc", maxResults: 1 },
    }),
  )
  return { count, oldest: oldest?.created ?? null }
}

/** Two scopes' open tasks as one: their counts summed, the older of their oldest. */
function summed(known: OpenTasks | undefined, open: OpenTasks): OpenTasks {
  if (known === undefined) return open
  return {
    count: known.count + open.count,
    oldest: earliestEngineDate([known.oldest, open.oldest]),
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
