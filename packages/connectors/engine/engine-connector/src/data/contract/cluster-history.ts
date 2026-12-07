/**
 * The cockpit's history of a Camunda 8 cluster's instance (#767, slice C5; owner decision Q4 a): the
 * path of the web app's instance screen (cluster-instance-read.ts), the instance's steps in start
 * order with their state and duration, mapped into the cockpit's history view model, whose Camunda
 * 7 builder (history-timeline-data.ts) stays as it was. The history query that pages a Camunda 7
 * engine's history reads that engine alone, so the route shows the newest steps of the path, at
 * most a page (`HISTORY_PAGE_SIZE`, the newest since they say where the instance is now, and since
 * a cut path is the newest steps the cluster holds), and counts the whole path: exactly, or as a
 * lower bound where the cluster cut it (`totalActivitiesAtLeast`). A step names no activity
 * instance or engine type (null), and the instance's state is the cluster's word. Its steps with an
 * open incident are those the instance view marks. An instance the cluster does not know, running or
 * ended, fails with the screen's refusal (`UNKNOWN_INSTANCE`).
 */

import type { InstanceScreenData, InstanceStateCode, PathRowData } from "@miragon/pulse-screens"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { HISTORY_PAGE_SIZE, type HistoryTimelineData } from "../../view-models.js"
import {
  type ElementNames,
  incidentElements,
  nameIn,
  readClusterInstance,
} from "./cluster-instance-read.js"

/**
 * The cluster's word for each state of an instance, as its history names it, and as
 * `engine_inspect_process_instance` names a cluster's instance (cluster-inspect.ts).
 */
export const STATE_WORDS: Readonly<Record<InstanceStateCode, string>> = {
  running: "ACTIVE",
  suspended: "SUSPENDED",
  completed: "COMPLETED",
  terminated: "TERMINATED",
}

type Step = HistoryTimelineData["activities"][number]
type HistoricInstance = NonNullable<HistoryTimelineData["processInstance"]>

/** A step of the path, named by the cluster or else by the instance's diagram. */
function stepOf(row: PathRowData, names: ElementNames): Step {
  return {
    id: null,
    activityId: row.elementId,
    activityName: row.elementName ?? nameIn(names, row.elementId),
    activityType: null,
    startTime: row.startedAt,
    endTime: row.endedAt ?? null,
    durationInMillis: row.durationMs ?? null,
    assignee: null,
    taskId: null,
    canceled: row.state === "canceled",
  }
}

/** The milliseconds from `start` to `end`; null where either is unknown or does not parse. */
function between(start: string | undefined, end: string | undefined): number | null {
  if (start === undefined || end === undefined) return null
  const milliseconds = Date.parse(end) - Date.parse(start)
  return Number.isNaN(milliseconds) ? null : Math.max(0, milliseconds)
}

/** The instance as the history's head names it. */
function instanceOf({ instance }: InstanceScreenData): HistoricInstance {
  const { id, definition, businessKey, startedAt, endedAt, state } = instance
  return {
    id,
    businessKey: businessKey ?? null,
    processDefinitionKey: definition.bpmnProcessId,
    processDefinitionName: definition.name ?? null,
    startTime: startedAt ?? null,
    endTime: endedAt ?? null,
    durationInMillis: between(startedAt, endedAt),
    state: STATE_WORDS[state],
  }
}

/** The cockpit's history of the instance `processInstanceId` on the cluster `engine`, at `now`. */
export async function buildClusterHistoryData(
  engine: ResolvedContractEngine,
  { processInstanceId }: { processInstanceId: string },
  now: () => Date = () => new Date(),
): Promise<HistoryTimelineData> {
  const { screen, names } = await readClusterInstance(engine, processInstanceId, now)
  return {
    processInstance: instanceOf(screen),
    activities: screen.path.slice(-HISTORY_PAGE_SIZE).map((row) => stepOf(row, names)),
    totalActivities: screen.path.length,
    ...(screen.cut?.includes("path") === true ? { totalActivitiesAtLeast: true as const } : {}),
    newestSteps: true,
    incidentActivityIds: incidentElements(screen),
    fetchedAt: screen.asOf,
    engineId: engine.engineId,
  }
}
