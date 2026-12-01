import { z } from "zod"
import {
  clusterDetailFilterShape,
  incidentsDashboardFilterShape,
  jobsFilterShape,
  processInstancesFeedShape,
  processScopeShape,
} from "../feed-contracts.js"
import { EngineDialectNotServedError, type ResolvedEngine } from "../lib/engine/resolve-engine.js"
import { pagingShape } from "../schemas/index.js"
import {
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INCIDENT_DETAIL_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../tool-names.js"
import { HISTORY_PAGE_SIZE } from "../view-models.js"
import { buildClusterDetailData } from "./cluster-detail-data.js"
import {
  buildCockpitDashboardData,
  buildJobPanelData,
  buildProcessInstancesData,
} from "./cockpit-data.js"
import type { ContractFeed, FeedInput, ReadContext } from "./feeds.js"
import { cachedEngineHealthData } from "./health-floor.js"
import { buildHistoryTimelineData } from "./history-timeline-data.js"
import { buildIncidentDetailData } from "./incident-detail-data.js"
import { buildIncidentsDashboardData } from "./incidents-dashboard-data.js"
import { buildInstanceDetailData } from "./instance-detail-data.js"
import { buildProcessIncidentsData } from "./process-incidents-data.js"

/**
 * The feeds of the cockpit's routes (#767, Q4 a): each is its route's one export, which the
 * route's start (`routes.ts`) and its `*_data` feed (`widget-tools/data-feeds.ts`) both read, so
 * the start view's data is the feed's payload by construction. Each is a contract feed: it reads
 * the engine its call resolved, of any dialect (`resolveRuntimeEngine`), with what a read needs
 * besides (`ReadContext`). A Camunda 7 engine it reads through today's builder over the engine's
 * client (`c7`), whose payload and failure stay what they were; an engine of another dialect
 * through a mapper over the shared screens' models, which a route gains once its mark
 * (`ROUTE_DIALECTS`) serves that dialect. None does yet, so such an engine is refused here as the
 * call-time net refuses it before.
 */

/** A route's read of a Camunda 7 engine: today's builder over the client its call resolved. */
type C7Read<TShape extends z.ZodRawShape, TData> = (
  input: FeedInput<TShape>,
  engine: ResolvedEngine,
  ctx: ReadContext,
) => Promise<TData>

/** A route's feed as `routeFeed` takes it: a contract feed's parts, its read by dialect. */
type RouteFeedParts<TShape extends z.ZodRawShape, TData> = Omit<
  ContractFeed<TShape, TData>,
  "engines" | "read"
> & { c7: C7Read<TShape, TData> }

/**
 * A route's feed over its Camunda 7 builder: its read dispatches on the engine the call resolved,
 * and says a failure as the branch threw it, so a Camunda 7 engine's failure text stays its
 * builder's. An engine of another dialect, which no route's mark serves yet, it refuses as the
 * call-time net does (ENGINE_DIALECT_NOT_SERVED), reading nothing.
 */
export function routeFeed<TShape extends z.ZodRawShape, TData extends object>({
  c7,
  ...feed
}: RouteFeedParts<TShape, TData>): ContractFeed<TShape, TData> {
  return {
    ...feed,
    engines: "contract",
    read: (input, engine, ctx) =>
      "client" in engine
        ? c7(input, engine, ctx)
        : Promise.reject(
            new EngineDialectNotServedError(engine.engineId, engine.backend, feed.dialects),
          ),
  }
}

export const overviewFeed = routeFeed({
  name: ENGINE_COCKPIT_OVERVIEW_DATA,
  title: "Cockpit overview data (internal)",
  description:
    "Internal JSON feed (no UI) for the cockpit overview: per-definition stats. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: {},
  c7: (_, { client, engineId }) => buildCockpitDashboardData(client, engineId),
})

export const healthFeed = routeFeed({
  name: ENGINE_HEALTH_DATA,
  title: "Engine health data (internal)",
  description:
    "Internal JSON feed (no UI) for the engine health verdict + incident clusters. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: {},
  c7: (_, { client, engineId }, { healthThresholds }) =>
    cachedEngineHealthData(client, engineId, healthThresholds),
})

export const clusterDetailFeed = routeFeed({
  name: ENGINE_CLUSTER_DETAIL_DATA,
  title: "Cluster detail data (internal)",
  description:
    "Internal JSON feed (no UI) for one failure cluster's detail. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: { ...clusterDetailFilterShape, ...pagingShape },
  c7: (args, { client, engineId }) => buildClusterDetailData(client, engineId, args),
})

export const processInstancesFeed = routeFeed({
  name: ENGINE_PROCESS_INSTANCES_DATA,
  title: "Process instances data (internal)",
  description:
    "Internal JSON feed (no UI) for a definition's running instances. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: processInstancesFeedShape,
  c7: (args, { client, engineId }) => buildProcessInstancesData(client, engineId, args),
})

export const instanceDetailFeed = routeFeed({
  name: ENGINE_INSTANCE_DETAIL_DATA,
  title: "Instance detail data (internal)",
  description:
    "Internal JSON feed (no UI) for a single process instance. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: { processInstanceId: z.string().describe("The process instance ID") },
  c7: (target, { client, engineId, ...urls }) =>
    buildInstanceDetailData(client, engineId, target, urls),
})

export const historyTimelineFeed = routeFeed({
  name: ENGINE_HISTORY_TIMELINE_DATA,
  title: "History timeline data (internal)",
  description:
    "Internal JSON feed (no UI) for one process instance's activity history, ended instances included. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: { processInstanceId: z.string().describe("The process instance ID") },
  c7: ({ processInstanceId }, { client, engineId }) =>
    buildHistoryTimelineData(client, engineId, {
      processInstanceId,
      maxResults: HISTORY_PAGE_SIZE,
    }),
})

export const jobsFeed = routeFeed({
  name: ENGINE_JOBS_DATA,
  title: "Jobs data (internal)",
  description: "Internal JSON feed (no UI) for jobs. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: { ...jobsFilterShape, ...pagingShape },
  c7: (args, { client, engineId }) => buildJobPanelData(client, engineId, args),
})

// The feeds below add `engineId` to their builder's result.

export const incidentsFeed = routeFeed({
  name: ENGINE_INCIDENTS_DATA,
  title: "Incidents dashboard data (internal)",
  description:
    "Internal JSON feed (no UI) for the incidents dashboard: open incidents grouped by process. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: incidentsDashboardFilterShape,
  c7: async (filters, { client, engineId, ...urls }) => ({
    ...(await buildIncidentsDashboardData(client, { ...urls, ...filters })),
    engineId,
  }),
})

export const processIncidentsFeed = routeFeed({
  name: ENGINE_PROCESS_INCIDENTS_DATA,
  title: "Process incidents data (internal)",
  description:
    "Internal JSON feed (no UI) for the unified definition view of one process, a key in one tenant: header, KPIs (incl. failed jobs), BPMN overlays, activity-grouped incidents. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: processScopeShape,
  c7: async (target, { client, engineId, ...urls }) => ({
    ...(await buildProcessIncidentsData(client, { ...urls, ...target })),
    engineId,
  }),
})

export const incidentDetailFeed = routeFeed({
  name: ENGINE_INCIDENT_DETAIL_DATA,
  title: "Incident detail data (internal)",
  description:
    "Internal JSON feed (no UI) for a single incident: stacktrace, BPMN with the failing activity, variables, activity tree, history. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: { incidentId: z.string().describe("The incident ID to inspect") },
  c7: async (target, { client, engineId, ...urls }) => ({
    ...(await buildIncidentDetailData(client, { ...urls, ...target })),
    engineId,
  }),
})
