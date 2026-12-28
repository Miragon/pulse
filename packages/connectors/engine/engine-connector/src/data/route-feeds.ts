import { z } from "zod"
import {
  clusterDetailFilterShape,
  incidentsDashboardFilterShape,
  type InstanceConditionsArgs,
  jobsFeedShape,
  type ProcessInstancesFeedArgs,
  processInstancesFeedShape,
  processScopeShape,
} from "../feed-contracts.js"
import {
  EngineDialectNotServedError,
  type ResolvedContractEngine,
  type ResolvedEngine,
} from "../lib/engine/resolve-engine.js"
import { edgeView, type TimedAtTop } from "../lib/engine/floor.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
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
import { EVERY_DIALECT } from "../view-models.dialects.js"
import { buildClusterDetailData } from "./cluster-detail-data.js"
import { buildClusterCauseData } from "./contract/cluster-cause.js"
import { buildClusterHealthData } from "./contract/cluster-health.js"
import { buildClusterHistoryData } from "./contract/cluster-history.js"
import { buildClusterIncidentsData } from "./contract/cluster-incidents.js"
import { buildClusterInstanceData } from "./contract/cluster-instance.js"
import { buildClusterInstancesData } from "./contract/cluster-instances.js"
import { nameUnnamedDefinitions } from "./definition-info.js"
import { latestOfList, tenantOfList } from "./list-tenants.js"
import { buildClusterJobsData } from "./contract/cluster-jobs.js"
import { buildClusterOverviewData } from "./contract/cluster-overview.js"
import { buildClusterProcessData } from "./contract/cluster-process.js"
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
 * through a mapper over the shared screens' models (`contract`), where the route's mark
 * (`ROUTE_DIALECTS`) serves that dialect, as for a Camunda 8 cluster (#767):
 *
 * - the overview and the incidents (slice C2);
 * - the process (slice C4);
 * - the instance list (slice C3);
 * - an instance and its history (slice C5);
 * - a cause (slice C7);
 * - the jobs (slice J4 of #841).
 *
 * A route without one refuses such an engine as the call-time net refuses it before.
 */

/** A route's read of a Camunda 7 engine: today's builder over the client its call resolved. */
type C7Read<TShape extends z.ZodRawShape, TData> = (
  input: FeedInput<TShape>,
  engine: ResolvedEngine,
  ctx: ReadContext,
) => Promise<TData>

/** A route's read of an engine of another dialect: a mapper over the shared screens' models. */
type ContractRead<TShape extends z.ZodRawShape, TData> = (
  input: FeedInput<TShape>,
  engine: ResolvedContractEngine,
  ctx: ReadContext,
) => Promise<TData>

/** A route's feed as `routeFeed` takes it: a contract feed's parts, its read by dialect. */
type RouteFeedParts<TShape extends z.ZodRawShape, TData> = Omit<
  ContractFeed<TShape, TData>,
  "engines" | "read"
> & { c7: C7Read<TShape, TData>; contract?: ContractRead<TShape, TData> }

/**
 * A route's feed over its Camunda 7 builder and, where its mark serves another dialect, its mapper:
 * its read dispatches on the engine the call resolved, its answer a view of it (`edgeView`), so it
 * names its oldest read whoever built it. A Camunda 7 engine's failure it says as the
 * builder threw it, so its text stays the builder's; another dialect's as the contract's
 * (`contractToolError`: its failure as its code, the hint after its message), as the screen feeds
 * say it, so `engine_open_cockpit` and the feed say it alike. An engine of another dialect without
 * a mapper it refuses as the call-time net does (ENGINE_DIALECT_NOT_SERVED), reading nothing.
 */
export function routeFeed<TShape extends z.ZodRawShape, TData extends object>({
  c7,
  contract,
  ...feed
}: RouteFeedParts<TShape, TData & TimedAtTop<TData>>): ContractFeed<TShape, TData> {
  return {
    ...feed,
    engines: "contract",
    read: (input, engine, ctx) => {
      if ("client" in engine) return edgeView(() => c7(input, engine, ctx))
      if (contract === undefined) {
        return Promise.reject(
          new EngineDialectNotServedError(engine.engineId, engine.backend, feed.dialects),
        )
      }
      return edgeView(() => contract(input, engine, ctx)).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  }
}

export const overviewFeed = routeFeed({
  name: ENGINE_COCKPIT_OVERVIEW_DATA,
  title: "Cockpit overview data (internal)",
  description:
    "Internal JSON feed (no UI) for the cockpit overview: per-definition stats. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: {},
  c7: (_, { client, engineId }) => buildCockpitDashboardData(client, engineId),
  contract: (_, engine, { healthThresholds }) => buildClusterOverviewData(engine, healthThresholds),
})

export const healthFeed = routeFeed({
  name: ENGINE_HEALTH_DATA,
  title: "Engine health data (internal)",
  description:
    "Internal JSON feed (no UI) for the engine health verdict + incident clusters. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: {},
  c7: (_, { client, engineId }, { healthThresholds }) =>
    cachedEngineHealthData(client, engineId, healthThresholds),
  contract: (_, engine, { healthThresholds }) => buildClusterHealthData(engine, healthThresholds),
})

export const clusterDetailFeed = routeFeed({
  name: ENGINE_CLUSTER_DETAIL_DATA,
  title: "Cluster detail data (internal)",
  description:
    "Internal JSON feed (no UI) for one failure cluster's detail. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: { ...clusterDetailFilterShape, ...pagingShape },
  c7: (args, { client, engineId }) => buildClusterDetailData(client, engineId, args),
  contract: (args, engine) => buildClusterCauseData(engine, args),
})

/**
 * A Camunda 7 engine pages its jobs (`list`) by offset: a cursor (`after`, a cluster's, which a
 * server lists only beside a cluster) is refused with words before anything is read, never
 * ignored. Its instance list pages by `after` where it reads as a cluster's (`c7Instances`).
 */
function refuseCursor(engineId: string, after: string | undefined, list: string) {
  if (after === undefined) return
  throw new Error(
    `Engine "${engineId}" pages ${list} by firstResult; after is a Camunda 8 cluster's cursor, so nothing was read.`,
  )
}

/** Whether a list asks for an exact business key or variable conditions (#980). */
function byConditions({ businessKey, variables }: InstanceConditionsArgs): boolean {
  return businessKey !== undefined || (variables?.length ?? 0) > 0
}

/**
 * The name of the key's process as the unfiltered list names it: the engine names a definition
 * from `<process>` only, the diagram's pool names it better (`nameUnnamedDefinitions`), which the
 * shared screens' list, a cluster's, does not read. Enrichment: a failed read leaves it null.
 */
async function processNameOf(
  { client }: ResolvedEngine,
  args: ProcessInstancesFeedArgs,
): Promise<string | null> {
  try {
    const latest = await latestOfList(client, args.processDefinitionKey, tenantOfList(args))
    if (latest === null) return null
    if (latest.name) return latest.name
    const [named] = await nameUnnamedDefinitions(client, [latest])
    return named?.name ?? null
  } catch {
    return null
  }
}

/**
 * A Camunda 7 engine's list by an exact business key or variable conditions reads as a cluster's,
 * over the shared screens' list (`buildClusterInstancesData`), so its rows and counts are those of
 * `engine_get_screen`, and pages by `after`; any other by today's builder, paged by offset.
 */
async function c7Instances(args: ProcessInstancesFeedArgs, engine: ResolvedEngine) {
  if (byConditions(args)) {
    const data = await buildClusterInstancesData(engine, args).catch((error: unknown) => {
      throw contractToolError(error)
    })
    if (data.processDefinitionName !== null) return data
    return { ...data, processDefinitionName: await processNameOf(engine, args) }
  }
  if (args.after !== undefined) {
    throw new Error(
      `Engine "${engine.engineId}" pages its instance list by firstResult, by after only with businessKey or variables, so nothing was read.`,
    )
  }
  // Without conditions or a cursor: the runtime's builder reads the filters it names alone.
  return buildProcessInstancesData(engine.client, engine.engineId, args)
}

export const processInstancesFeed = routeFeed({
  name: ENGINE_PROCESS_INSTANCES_DATA,
  title: "Process instances data (internal)",
  description:
    "Internal JSON feed (no UI) for a definition's running instances. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: processInstancesFeedShape,
  c7: (args, engine) => c7Instances(args, engine),
  contract: (args, engine) => buildClusterInstancesData(engine, args),
})

export const instanceDetailFeed = routeFeed({
  name: ENGINE_INSTANCE_DETAIL_DATA,
  title: "Instance detail data (internal)",
  description:
    "Internal JSON feed (no UI) for a single process instance. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: { processInstanceId: z.string().describe("The process instance ID") },
  c7: (target, { client, engineId, ...urls }) =>
    buildInstanceDetailData(client, engineId, target, urls),
  contract: (target, engine) => buildClusterInstanceData(engine, target),
})

export const historyTimelineFeed = routeFeed({
  name: ENGINE_HISTORY_TIMELINE_DATA,
  title: "History timeline data (internal)",
  description:
    "Internal JSON feed (no UI) for one process instance's activity history, ended instances included. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: { processInstanceId: z.string().describe("The process instance ID") },
  c7: ({ processInstanceId }, { client, engineId }) =>
    buildHistoryTimelineData(client, engineId, {
      processInstanceId,
      maxResults: HISTORY_PAGE_SIZE,
    }),
  contract: (target, engine) => buildClusterHistoryData(engine, target),
})

export const jobsFeed = routeFeed({
  name: ENGINE_JOBS_DATA,
  title: "Jobs data (internal)",
  description: "Internal JSON feed (no UI) for jobs. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: jobsFeedShape,
  // The cursor is a cluster's: a server without one offers it nowhere.
  servedParams: { after: ["c8"] },
  c7: async ({ after, ...args }, { client, engineId }) => {
    refuseCursor(engineId, after, "its jobs")
    return buildJobPanelData(client, engineId, args)
  },
  contract: (args, engine) => buildClusterJobsData(engine, args),
})

// The feeds below add `engineId` to their builder's result.

export const incidentsFeed = routeFeed({
  name: ENGINE_INCIDENTS_DATA,
  title: "Incidents dashboard data (internal)",
  description:
    "Internal JSON feed (no UI) for the incidents dashboard: open incidents grouped by process. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: incidentsDashboardFilterShape,
  c7: async (filters, { client, engineId, ...urls }) => ({
    ...(await buildIncidentsDashboardData(client, { ...urls, ...filters })),
    engineId,
  }),
  contract: (filters, engine) => buildClusterIncidentsData(engine, filters),
})

export const processIncidentsFeed = routeFeed({
  name: ENGINE_PROCESS_INCIDENTS_DATA,
  title: "Process incidents data (internal)",
  // True of either dialect: a cluster's view counts no failed jobs and groups no incident by
  // activity, which Camunda 7's does (#767, slice C4).
  description:
    "Internal JSON feed (no UI) for the unified definition view of one process, a key in one tenant: header, KPIs, BPMN overlays. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: processScopeShape,
  c7: async (target, { client, engineId, ...urls }) => ({
    ...(await buildProcessIncidentsData(client, { ...urls, ...target })),
    engineId,
  }),
  contract: (target, engine) => buildClusterProcessData(engine, target),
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
