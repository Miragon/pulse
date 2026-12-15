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
 * service task holds none. It tells that of its own version's tokens alone: a redeploy may give an
 * id another type (a user task in one version, a service task in the next), so an element where a
 * version other than the diagram's holds a token is read too, and its count, never the diagram,
 * says whether tasks wait there, as Camunda 7 reads it (activity-open-tasks.ts, #941). A token is
 * one running there or held by an incident raised there, since a task listener's or a job-worker
 * task's incident holds its task open. Every other element counts 0 without a read: a task waits
 * only while its element holds the token. Decision 13: a Camunda user task (the diagram draws
 * `zeebe:userTask` there or cannot tell) whose statistics hold a running token while the search
 * finds no task counts null, never 0, as a cluster without the READ_USER_TASK grant (8.10 filters
 * silently) or whose exporter lags lists none; an element read for another version's token is
 * judged so by the diagram too, as a process's count judges its running elements
 * (process-open-tasks.ts), so the process and its elements agree. A count the cluster stopped
 * (past 10,000) is a lower bound, and where it holds job-worker tasks the search cannot list (a
 * `part`), the oldest is unknown. The counts are read eight at once through the call's runtime and
 * stand on the answer's floor (activity-counts.ts), the tool's primary as Camunda 7's are, an
 * enrichment of the cockpit's process.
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

/** The diagram the counts are summed onto: its version's id, and its XML (null where unread). */
export interface TaskDiagram {
  readonly id: string
  readonly xml: string | null
}

/** An element's tokens in a scope: running, held (running or by an incident), and where. */
interface Tokens {
  readonly running: number
  readonly held: number
  /** Whether a version other than the diagram's holds one of them. */
  readonly elsewhere: boolean
}

/** Each element's tokens in `scope`, its versions' statistics summed. */
function tokensOf(scope: ElementScope, diagramId: string): Map<string, Tokens> {
  const tokens = new Map<string, Tokens>()
  for (const { id, statistics } of scope.versions) {
    for (const { elementId, active, incidents } of statistics) {
      const known = tokens.get(elementId) ?? { running: 0, held: 0, elsewhere: false }
      tokens.set(elementId, {
        running: known.running + active,
        held: known.held + active + incidents,
        elsewhere: known.elsewhere || (id !== diagramId && active + incidents > 0),
      })
    }
  }
  return tokens
}

/**
 * A scope's reads: each element that holds a token in a version of it, where the diagram tells a
 * task may wait or another version than the diagram's holds one, which it cannot tell of.
 */
function asksOf(scope: ElementScope, diagramId: string, { mayHold, camunda }: Kinds): Ask[] {
  return [...tokensOf(scope, diagramId)].flatMap(([elementId, { running, held, elsewhere }]) =>
    held > 0 && (mayHold(elementId) || elsewhere)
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
 * The open user tasks at each element of `scopes` that may hold one, on `diagram` (its XML null
 * where unread), summed over the scopes; an element absent holds none, one null was not read.
 */
export async function readElementOpenTasks(
  runtime: ProcessRuntime,
  scopes: readonly ElementScope[],
  diagram: TaskDiagram,
): Promise<Map<string, ElementTasks>> {
  const kinds = kindsOf(diagram.xml)
  const asks = scopes.flatMap((scope) => asksOf(scope, diagram.id, kinds))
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
