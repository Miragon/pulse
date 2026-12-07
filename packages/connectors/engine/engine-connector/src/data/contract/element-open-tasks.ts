/**
 * A Camunda 8 cluster's open user tasks per element (`engine_activity_counts` and the cockpit's
 * process on it, #841 U3): one count of the contract's open user tasks (`countOpenTasks`, U1, the
 * job-worker user tasks among them through c8-core's count of their jobs, U2) per scope
 * (element-scopes.ts, the scopes of the jobs without retries) and element that may hold a task and
 * holds a token in a version of that scope, and where it counts any its oldest (`searchOpenTasks`,
 * oldest first, one row), summed per element over the scopes by Camunda 7's rule (`summed`). An
 * element may hold a task where the diagram draws a user task there or cannot tell (unread, or only
 * another version draws it), as on Camunda 7; the diagram tells every element it names, of any tag
 * and prefix (`bpmnTagsById`), so an ad-hoc subprocess, a plain task or a `bpmn2:` diagram's
 * service task holds none. A token is one running there or held by an incident raised there, since
 * a task listener's or a job-worker task's incident holds its task open. Every other element
 * counts 0 without a read: a task waits only while its element holds the token. Decision 13: a
 * Camunda user task (the diagram draws `zeebe:userTask` there or cannot tell) whose statistics hold
 * a running token while the search finds no task counts null, never 0, as a cluster without the
 * READ_USER_TASK grant (8.10 filters silently) or whose exporter lags lists none. A count the cluster stopped (past 10,000) is a lower bound, and where it holds
 * job-worker tasks the search cannot list (a `part`), the oldest is unknown. The counts are read
 * eight at once through the call's runtime and stand on the answer's floor (activity-counts.ts),
 * the tool's primary as Camunda 7's are, an enrichment of the cockpit's process.
 */

import { mapLimit } from "@miragon/pulse-c7-core"
import { ElementId, type ProcessRuntime, type TaskFilter } from "@miragon/pulse-engine-core"
import { bpmnCamundaUserTaskIds, bpmnTagsById } from "../../lib/bpmn/bpmn-parse.js"
import { type OpenTasks, summed } from "../activity-open-tasks.js"
import type { ElementScope } from "./element-scopes.js"

/** Counts read at once, as the jobs without retries are (element-failed-jobs.ts). */
const COUNTS_AT_ONCE = 8

/** An element's open user tasks: null where they could not be read (decision 13). */
export type ElementTasks = OpenTasks | null

/** One read of a scope's open user tasks at an element, and whether it must find one. */
interface Ask {
  readonly scope: ElementScope
  readonly elementId: string
  /** A Camunda user task with a running token: a task waits there. */
  readonly mustFind: boolean
}

/** What the diagram tells of an element: whether a user task, and a Camunda user task, may wait. */
interface Kinds {
  readonly mayHold: (elementId: string) => boolean
  readonly camunda: (elementId: string) => boolean
}

/**
 * The kinds the diagram `xml` (null where unread) tells: a user task may wait where it draws one
 * or names no element (unread, or only another version draws it), a Camunda user task where it
 * draws one with `zeebe:userTask` or names no element; it names every element of any tag. A
 * process's count judges its running elements by the same rule (process-open-tasks.ts, #841 U4).
 */
export function kindsOf(xml: string | null): Kinds {
  if (xml === null) return { mayHold: () => true, camunda: () => true }
  const tags = bpmnTagsById(xml)
  const camunda = new Set(bpmnCamundaUserTaskIds(xml))
  return {
    mayHold: (elementId) => (tags.get(elementId) ?? "userTask") === "userTask",
    camunda: (elementId) => !tags.has(elementId) || camunda.has(elementId),
  }
}

/** A scope's reads: each element that may hold a task and holds a token in a version of it. */
function asksOf(scope: ElementScope, { mayHold, camunda }: Kinds): Ask[] {
  const tokens = new Map<string, { running: number; held: number }>()
  for (const statistic of scope.versions.flatMap(({ statistics }) => statistics)) {
    const known = tokens.get(statistic.elementId) ?? { running: 0, held: 0 }
    tokens.set(statistic.elementId, {
      running: known.running + statistic.active,
      held: known.held + statistic.active + statistic.incidents,
    })
  }
  return [...tokens].flatMap(([elementId, { running, held }]) =>
    held > 0 && mayHold(elementId)
      ? [{ scope, elementId, mustFind: running > 0 && camunda(elementId) }]
      : [],
  )
}

/** The open tasks `ask` names, read through `runtime`: their count, and where any the oldest. */
async function openTasksOf(
  runtime: ProcessRuntime,
  { scope, elementId, mustFind }: Ask,
): Promise<ElementTasks> {
  const filter: TaskFilter = { ...scope.filter, elementId: ElementId(elementId) }
  const { count, atLeast } = await runtime.countOpenTasks(filter)
  if (count === 0 && atLeast !== true) return mustFind ? null : { count, oldest: null }
  const { items, part } = await runtime.searchOpenTasks(filter, { limit: 1 })
  const oldest = items[0]?.createdAt
  const bound = atLeast === true ? { atLeast } : {}
  return oldest === undefined || part === true
    ? { count, oldest: null, ...bound, oldestUnknown: true }
    : { count, oldest, ...bound }
}

/**
 * The open user tasks at each element of `scopes` that may hold one, on the diagram `xml` (null
 * where unread), summed over the scopes; an element absent holds none, one null was not read.
 */
export async function readElementOpenTasks(
  runtime: ProcessRuntime,
  scopes: readonly ElementScope[],
  xml: string | null,
): Promise<Map<string, ElementTasks>> {
  const kinds = kindsOf(xml)
  const asks = scopes.flatMap((scope) => asksOf(scope, kinds))
  const read = await mapLimit(asks, COUNTS_AT_ONCE, async (ask) => ({
    elementId: ask.elementId,
    tasks: await openTasksOf(runtime, ask),
  }))
  const byElement = new Map<string, ElementTasks>()
  for (const { elementId, tasks } of read) {
    const known = byElement.get(elementId)
    byElement.set(elementId, known === null || tasks === null ? null : summed(known, tasks))
  }
  return byElement
}
