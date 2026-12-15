import type { Client } from "@miragon/pulse-c7-client"
import type { ActivityStatisticsArgs } from "../feed-contracts.js"
import type {
  ActivityStatisticsActivity,
  ActivityStatisticsData,
  ActivityThroughputData,
} from "../view-models.js"
import { placeOnDiagram, readDiagramXml } from "./activity-diagram.js"
import { readActivityThroughput } from "./activity-throughput.js"
import { readProcessVersions } from "./cockpit-process.js"
import { type ElementCounts, readElementCountsWithHolders } from "./element-counts.js"
import { readRunningOpenTasks } from "./running-open-tasks.js"

type Counts = Pick<
  ActivityStatisticsActivity,
  "running" | "failedJobs" | "openTasks" | "incidents" | "incidentsInCalledInstances"
>

/**
 * Each element's counts, its open tasks those `tasks` counts (none where it read none, null where
 * they are unknown); nothing there is no row.
 */
function countsPerElement(
  elements: Map<string, ElementCounts>,
  tasks: ReadonlyMap<string, number> | null,
): Map<string, Counts> {
  return new Map(
    [...elements]
      .map(([id, element]): [string, Counts] => [
        id,
        {
          running: element.active,
          incidents: element.incidents,
          incidentsInCalledInstances: element.incidentsInCalledInstances,
          failedJobs: element.failedJobs,
          openTasks: tasks === null ? null : (tasks.get(id) ?? 0),
        },
      ])
      .filter(
        ([, c]) =>
          c.running > 0 || c.failedJobs > 0 || c.incidents > 0 || c.incidentsInCalledInstances > 0,
      ),
  )
}

/**
 * The process flow's "Running": what runs at each element of a process (a key in one tenant,
 * `readProcessVersions`, its every version and its latest in one read) now. Old versions keep
 * running after a redeploy, so every version of the process is read (#335 N60) and summed per
 * element onto its latest version's diagram; an element only an older version has says so
 * (`inDiagram: false`). Each version's counts are the shared process screen's
 * (`readElementCountsWithHolders`, one statistics read with the jobs without retries and every
 * incident at an element, and the incidents at its call activities whole, four versions at once, on
 * the floor of 30 s per caller): the tokens without those a root incident holds, the root incidents
 * raised there and, apart, the incidents of the instances a call activity called, and its jobs
 * without retries. Each element's open user tasks are those `engine_activity_counts` counts there,
 * in the process's runs, by its rule over the versions that hold each element's tokens
 * (`readRunningOpenTasks`, an enrichment on a floor of its own, 30 s per caller or until a write),
 * as a cluster's flow shows them (#941).
 */
async function readRunning(
  client: Client,
  key: string,
  tenantId: string | undefined,
): Promise<Omit<ActivityStatisticsData, "engineId">> {
  // Primary: an unknown key or tenant is a not-found error, never a view of zeros.
  const process = await readProcessVersions(client, key, tenantId)
  const { latest: diagram, versions } = process
  const versionIds = versions.map((version) => version.id)
  const [elements, bpmnXml] = await Promise.all([
    readElementCountsWithHolders(client, versionIds),
    readDiagramXml(client, diagram),
  ])
  const tasks = await readRunningOpenTasks(client, process, elements, bpmnXml)
  const place = placeOnDiagram(bpmnXml)
  const activities = [...countsPerElement(elements.counts, tasks)]
    .map(([activityId, counts]) => ({ activityId, ...place(activityId), ...counts }))
    .sort(
      (a, b) =>
        b.running - a.running ||
        b.incidents - a.incidents ||
        b.incidentsInCalledInstances - a.incidentsInCalledInstances ||
        a.activityId.localeCompare(b.activityId, "en"),
    )
  return {
    processDefinitionKey: key,
    ...(process.tenantId === null ? {} : { tenantId: process.tenantId }),
    source: "runtime",
    diagramDefinitionId: diagram.id,
    diagramVersion: diagram.version,
    versionCount: versions.length,
    activities,
  }
}

/** The feed's payload: "Running" (`runtime`) or "Throughput" (`history`). */
export type ActivityStatisticsFeedData = ActivityStatisticsData | ActivityThroughputData

/** Each variant without the engine id the feed adds (a plain `Omit` would merge the variants). */
type WithoutEngineId<T> = T extends unknown ? Omit<T, "engineId"> : never

/**
 * The process flow's element counts of one process, read from the engine REST API: what runs at
 * each element now (`runtime`), or what the instances started in the last 30 days passed there
 * (`history`, kept per engine client, caller, key and tenant for the hour).
 */
export function buildActivityStatisticsData(
  client: Client,
  { processDefinitionKey, tenantId, source }: ActivityStatisticsArgs,
  nowMs: number = Date.now(),
): Promise<WithoutEngineId<ActivityStatisticsFeedData>> {
  return source === "history"
    ? readActivityThroughput(client, { key: processDefinitionKey, tenantId }, nowMs)
    : readRunning(client, processDefinitionKey, tenantId)
}
