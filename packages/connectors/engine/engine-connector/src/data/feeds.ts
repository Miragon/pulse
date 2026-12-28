import { z } from "zod"
import { activityIncidentsPageShape, activityStatisticsShape } from "../feed-contracts.js"
import { diagramXmlOf } from "../lib/engine/diagram-xml.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  type ResolvedEngine,
  type RuntimeEngine,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { edgeView, type TimedAtTop } from "../lib/engine/floor.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { type EngineMark, engineServing } from "../lib/engine/served-engines.js"
import { BOARD_ID, type BoardFiles } from "../board-files.js"
import {
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_ACTIVITY_STATISTICS_DATA,
  ENGINE_BOARD_DATA,
  ENGINE_BPMN_XML_DATA,
  ENGINE_JOB_BACKLOG_DATA,
} from "../tool-names.js"
import type { EngineDialect } from "../view-models.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"
import {
  buildActivityStatisticsData,
  type ActivityStatisticsFeedData,
} from "./activity-statistics-data.js"
import { boardOf, type BoardEngineResolver, cachedBoardData } from "./board-data.js"
import type { VerdictThresholds } from "@miragon/pulse-c7-core"
import { buildJobBacklogData } from "./job-backlog-data.js"
import { buildActivityIncidentsData } from "./activity-incidents-data.js"
import { buildClusterActivityIncidentsData } from "./contract/cluster-activity-incidents.js"
import {
  clusterDetailFeed,
  healthFeed,
  historyTimelineFeed,
  incidentDetailFeed,
  incidentsFeed,
  instanceDetailFeed,
  jobsFeed,
  overviewFeed,
  processIncidentsFeed,
  processInstancesFeed,
  routeFeed,
} from "./route-feeds.js"

/**
 * The cockpit's `*_data` feeds, described once: name, title, the description the model reads,
 * input shape and read. `widget-tools/data-feeds.ts` registers `DATA_FEEDS`, and a route of
 * `routes.ts` starts from its feed's read (`route-feeds.ts`), so the start view's data is the
 * feed's payload by construction. A feed reads the one Camunda 7 engine its `engine` parameter
 * resolves to (`DataFeed`), the one engine of any dialect it resolves to through the engine
 * contract (`ContractFeed`: a diagram's XML, a route's), or names its own engines and takes no
 * `engine` (`NamingFeed`: a board's).
 */

export type FeedInput<TShape extends z.ZodRawShape> = z.output<z.ZodObject<TShape>>

/** What a read needs besides its engine: the deployment's health thresholds. */
export interface ReadContext {
  healthThresholds: VerdictThresholds
}

/** An app-only JSON feed: the widget's refresh, paging and navigation. */
export interface DataFeed<TShape extends z.ZodRawShape = z.ZodRawShape, TData = object> {
  name: string
  title: string
  description: string
  /** Its mark: it reads the Camunda 7 REST API through the engine's client. */
  dialects: readonly ["c7"]
  shape: TShape
  // A method, so a feed of any shape fits the list of every feed.
  read(input: FeedInput<TShape>, engine: ResolvedEngine, ctx: ReadContext): Promise<TData>
}

/** A feed of the Camunda 7 REST API, its answer a view (`edgeView`). */
export const dataFeed = <TShape extends z.ZodRawShape, TData extends object>(
  feed: DataFeed<TShape, TData & TimedAtTop<TData>>,
): DataFeed<TShape, TData> => ({
  ...feed,
  read: (input, engine, ctx) => edgeView(() => feed.read(input, engine, ctx)),
})

/** What a feed that names its own engines reads with. */
export interface NamedReadContext {
  /** The engine a name resolves to under the call: by that name alone, never the default. */
  resolve: BoardEngineResolver
  /** The boards of ENGINE_BOARDS_DIR; none without it. */
  boards?: BoardFiles
}

/**
 * What a read that names its own engines (a board's) reads with under one call: each engine by
 * its name alone, never the default (invariant 2), of a dialect its mark serves (the call-time
 * net), and the boards of ENGINE_BOARDS_DIR. The board feed, the cockpit's board and the model's
 * board tool read through it.
 */
export function namedReads(
  { registry, boards }: { registry: EngineRegistry; boards?: BoardFiles | undefined },
  mark: EngineMark,
  call?: EngineCallContext,
): NamedReadContext {
  return {
    resolve: (name) => resolveRuntimeEngine(engineServing(name, registry, mark), registry, call),
    ...(boards ? { boards } : {}),
  }
}

/** An app-only JSON feed that names its own engines, so it takes no `engine` parameter. */
export interface NamingFeed<TShape extends z.ZodRawShape = z.ZodRawShape, TData = object> {
  name: string
  title: string
  description: string
  /** Its mark: the dialects of the engines it reads. */
  dialects: readonly EngineDialect[]
  shape: TShape
  engines: "named"
  // A method, so a feed of any shape fits the list of every feed.
  read(input: FeedInput<TShape>, ctx: NamedReadContext): Promise<TData>
}

const namingFeed = <TShape extends z.ZodRawShape, TData extends object>(
  feed: NamingFeed<TShape, TData>,
) => feed

/**
 * An app-only JSON feed of the one engine its `engine` parameter resolves to, of any dialect the
 * server reads (`resolveRuntimeEngine`): it reads through the engine contract, with what a read
 * needs besides (the verdict's thresholds), and its read says a failure itself: `contractFeed`'s
 * as the contract's, a route's as its dialect's branch throws it (`route-feeds.ts`).
 */
export interface ContractFeed<TShape extends z.ZodRawShape = z.ZodRawShape, TData = object> {
  name: string
  title: string
  description: string
  /** Its mark: the dialects whose engines it reads through the contract. */
  dialects: readonly EngineDialect[]
  shape: TShape
  /**
   * The parameters only some dialects' engines take, by name: each listed only where an engine of
   * one of them is served, so a server without one offers it nowhere (the jobs list's cursor,
   * a Camunda 8 cluster's); every other parameter is listed wherever the feed is.
   */
  servedParams?: { readonly [K in keyof TShape]?: readonly EngineDialect[] }
  engines: "contract"
  // A method, so a feed of any shape fits the list of every feed.
  read(input: FeedInput<TShape>, engine: RuntimeEngine, ctx: ReadContext): Promise<TData>
}

/**
 * A contract feed whose answer is a view (`edgeView`) and whose failed read says the contract's
 * failure and the hint it carries, on an engine of any dialect (`contractToolError`): a diagram's
 * XML, the web app's screens.
 */
export const contractFeed = <TShape extends z.ZodRawShape, TData extends object>(
  feed: ContractFeed<TShape, TData & TimedAtTop<TData>>,
): ContractFeed<TShape, TData> => ({
  ...feed,
  read: (input, engine, ctx) =>
    edgeView(() => feed.read(input, engine, ctx)).catch((error: unknown) => {
      throw contractToolError(error)
    }),
})

const bpmnXmlFeed = contractFeed({
  name: ENGINE_BPMN_XML_DATA,
  title: "BPMN XML data (internal)",
  description:
    "Internal JSON feed (no UI): one deployed process definition's BPMN 2.0 XML, by id, which every diagram in the views draws.",
  dialects: EVERY_DIALECT,
  shape: {
    processDefinitionId: z.string().min(1).describe("The deployed version's id."),
  },
  engines: "contract",
  read: async ({ processDefinitionId }, engine) => ({
    processDefinitionId,
    bpmnXml: await diagramXmlOf(engine, processDefinitionId),
  }),
})

// The feeds below add `engineId` to their builder's result.

const jobBacklogFeed = dataFeed({
  name: ENGINE_JOB_BACKLOG_DATA,
  title: "Job backlog data (internal)",
  description:
    "Internal JSON feed (no UI) for the cross-engine overview: one engine's executable, suspended and later-due jobs and its external tasks. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: {},
  read: async (_, { client, engineId }) => ({
    ...(await buildJobBacklogData(client)),
    engineId,
  }),
})

// A group's rows of the process route: Camunda 7's builder, a cluster's mapper (#767 C7).
const activityIncidentsFeed = routeFeed({
  name: ENGINE_ACTIVITY_INCIDENTS_DATA,
  title: "Activity incidents data (internal)",
  description:
    "Internal JSON feed (no UI) for one activity's incident rows, cursor-paged. Prefer engine_open_cockpit.",
  dialects: EVERY_DIALECT,
  shape: activityIncidentsPageShape,
  c7: async (filters, { client, engineId, ...urls }) => ({
    ...(await buildActivityIncidentsData(client, { ...urls, ...filters })),
    engineId,
  }),
  contract: (filters, engine) => buildClusterActivityIncidentsData(engine, filters),
})

const activityStatisticsFeed = dataFeed({
  name: ENGINE_ACTIVITY_STATISTICS_DATA,
  title: "Activity statistics data (internal)",
  description:
    "Internal JSON feed (no UI) for the process flow: what runs at each element of a process (a key in one tenant) now, or what the instances started in the last 30 days passed there, over every deployed version. Prefer engine_open_cockpit.",
  dialects: ["c7"],
  shape: activityStatisticsShape,
  read: async (args, { client, engineId }): Promise<ActivityStatisticsFeedData> => ({
    ...(await buildActivityStatisticsData(client, args)),
    engineId,
  }),
})

export const boardFeed = namingFeed({
  name: ENGINE_BOARD_DATA,
  title: "Board data (internal)",
  description:
    "Internal JSON feed (no UI) for one board of the server's board files (ENGINE_BOARDS_DIR), by its id: each engine's state and each tile's numbers, read from the engines the board names, kept for 30 seconds per caller.",
  dialects: EVERY_DIALECT,
  shape: {
    board: z
      .string()
      .regex(BOARD_ID)
      .describe("The board's id: its file's name without .board.json."),
  },
  engines: "named",
  read: ({ board }, { resolve, boards }) => cachedBoardData(boardOf(boards, board), resolve),
})

/** Every `*_data` feed of the cockpit in registration order; a route's feed must be listed. */
export const DATA_FEEDS: readonly (DataFeed | ContractFeed | NamingFeed)[] = [
  overviewFeed,
  healthFeed,
  clusterDetailFeed,
  processInstancesFeed,
  bpmnXmlFeed,
  instanceDetailFeed,
  historyTimelineFeed,
  jobsFeed,
  jobBacklogFeed,
  incidentsFeed,
  processIncidentsFeed,
  activityIncidentsFeed,
  activityStatisticsFeed,
  incidentDetailFeed,
  boardFeed,
]
