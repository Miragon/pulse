import {
  LIST_PAGE_SIZE,
  type AppSection,
  type CockpitSection,
  type CockpitStartData,
  type CockpitView,
  type InstancesCount,
  type ListTenant,
  type ProcessInstancesData,
} from "../view-models.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import { callRuntimeOf } from "../lib/engine/runtime-parts.js"
import { outsideFacts } from "../lib/shared/outside-facts.js"
import { boardFacts } from "./board-facts.js"
import { boardFeed, type NamedReadContext, type ReadContext } from "./feeds.js"
import { tenantedProcesses } from "./health-processes.js"
import { atLeastFact, flagFact } from "./route-fact-flags.js"
import { landingDataOf, landingFacts } from "./landing-data.js"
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
} from "./route-feeds.js"

/**
 * The cockpit's routes, described once: the ids each needs and takes, its start data (its feed's
 * read, `route-feeds.ts`, with the args its widget's first page sends) and its facts for the
 * model. `widget-tools/cockpit.ts` derives the `view` enum and the id checks from
 * `COCKPIT_ROUTES`, and `cockpit-start.ts` dispatches the start view to its route.
 * `COCKPIT_ROUTES` is total over the sections and `needs`/`takes` name fields of the route's own
 * view, so a route missing here, or an id its view lacks, fails to compile. A route's `scope` says
 * what it reads: one engine the call resolved, of any dialect its mark serves (`engine`), or at
 * app level (`app`) the engines it names itself (a board) or the engine list (the landing), so its
 * start resolves no engine and takes no `engine` argument. The landing is the one route without a
 * feed of its own: its start is the boards the engine list names, which its widgets read.
 */

type ViewOf<S extends CockpitSection> = Extract<CockpitView, { section: S }>

/** A start param of one route: a field of its view, besides its section and its display label. */
type ParamOf<S extends CockpitSection> = Exclude<keyof ViewOf<S>, "section" | "label">

/**
 * The ids a start view may carry, besides `view` itself: every route's params, read off
 * `CockpitView`, so `widget-tools/cockpit.ts` holds its input shape to the view models.
 */
export type StartParam = { [S in CockpitSection]: ParamOf<S> }[CockpitSection]

export type Facts = Record<string, unknown>

/** What a route's facts may name besides its view and data: the call's own. */
export interface CallFacts {
  /** Every configured engine's id in the order of the profiles, a refused one too. */
  readonly engines: readonly string[]
}

/** The routes of one engine: every section but the app's. */
export type EngineSection = Exclude<CockpitSection, AppSection>

/** What one cockpit route says, whichever its scope. */
interface RouteParts<S extends CockpitSection> {
  /** The ids the view requires, and the ones it takes besides. */
  needs: readonly ParamOf<S>[]
  takes: readonly ParamOf<S>[]
  /**
   * The model's view of the route: ids, verdicts and counts as compact JSON with English keys,
   * engine text clipped, never XML. A null fact is unknown, never 0; an `undefined` one is left
   * out of the JSON. An incident count is of open root incidents, as the view counts them, and a
   * key that names incidents says so (`openRootIncidents`, `rootIncidentCount`); a cluster's counts
   * are its root incidents by its definition.
   */
  facts: (view: ViewOf<S>, data: CockpitStartData[S], call: CallFacts) => Facts
}

/**
 * A route of one engine, as `engine_open_cockpit` opens it on the engine the call resolved
 * (`resolveRuntimeEngine`), one its mark (`ROUTE_DIALECTS`) serves.
 */
interface EngineRoute<S extends CockpitSection> extends RouteParts<S> {
  scope: "engine"
  /** The start data: the route's feed read with the args its widget's first page sends. */
  start: (view: ViewOf<S>, engine: RuntimeEngine, ctx: ReadContext) => Promise<CockpitStartData[S]>
}

/**
 * An app route: it reads the engines it names, each by its name under the call, or the server's
 * boards alone (the landing).
 */
interface AppRoute<S extends CockpitSection> extends RouteParts<S> {
  scope: "app"
  /** The start data: the route's feed read with the args its view sends; the landing's boards. */
  start: (view: ViewOf<S>, ctx: NamedReadContext) => Promise<CockpitStartData[S]>
}

/** One cockpit route, its scope fixed by its section. */
type CockpitRoute<S extends CockpitSection> = S extends AppSection ? AppRoute<S> : EngineRoute<S>

/**
 * A list's first page as its widget asks for it: by offset on Camunda 7; a Camunda 8 cluster's
 * instance list takes `firstResult` 0 as its first page and refuses any other offset, since it
 * pages by the cursor of the page before (#767 C3).
 */
const PAGE_0 = { firstResult: 0, maxResults: LIST_PAGE_SIZE }

/** Engine text is stacktrace-sized: flattened and capped, null stays null. */
function clip(text: string | null, max: number): string | null {
  if (text === null) return null
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/**
 * A count of the instance list the cluster stopped at, as a fact of its own beside it
 * (`totalCountAtLeast`); none where it is exact, as every Camunda 7 count is.
 */
function instancesAtLeast(data: ProcessInstancesData, count: InstancesCount): Facts {
  return data.atLeast?.includes(count) === true ? { [`${count}AtLeast`]: true } : {}
}

/**
 * The tenant a list read, where its answer names one (the jobs a start narrowed to it, a cluster's
 * instance list of a key in several tenants), as the cockpit's model context names a list's:
 * `onlyTenant`, the runs in none `withoutTenantId`, since a null fact reads as unknown. A Camunda
 * 7 instance list's start names none.
 */
function listTenant(onlyTenant: ListTenant | undefined): Facts {
  if (onlyTenant === undefined) return {}
  return onlyTenant === null ? { withoutTenantId: true } : { onlyTenant }
}

function instanceState(instance: { ended: boolean; suspended: boolean }): string {
  if (instance.ended) return "ended"
  return instance.suspended ? "suspended" : "running"
}

/**
 * Every cockpit route; total over the sections, so a new section fails to compile until it is
 * here, and the key order is the order of `engine_open_cockpit`'s `view` enum.
 */
export const COCKPIT_ROUTES: { readonly [S in CockpitSection]: CockpitRoute<S> } = {
  overview: {
    scope: "engine",
    needs: [],
    takes: [],
    start: async (_, engine, ctx) => {
      // The health and the processes read a cluster through one runtime of the call, so it reads
      // the cluster's version once for both.
      const runtime = callRuntimeOf(engine, ctx.runtime)
      const call: ReadContext = runtime === undefined ? ctx : { ...ctx, runtime }
      const [health, definitions] = await Promise.all([
        healthFeed.read({}, engine, call),
        overviewFeed.read({}, engine, call),
      ])
      return { health, definitions }
    },
    facts: (_, { health, definitions }) => {
      const top = health.clusters[0]
      const s = health.summary
      return {
        status: health.status,
        statusRule: health.statusRule,
        openRootIncidents: s.totalIncidents,
        ...atLeastFact(s.atLeast, "totalIncidents", "openRootIncidentsAtLeast"),
        ...outsideFacts(s.outsideAnyProcess),
        rootIncidentsLastHour: s.lastHourIncidents,
        affectedActivities: s.affectedActivities,
        affectedDefinitions: s.affectedDefinitions,
        runningInstances: s.runningInstances,
        totalDefinitions: s.totalDefinitions,
        started24h: s.started24h,
        ...atLeastFact(s.atLeast, "started24h", "started24hAtLeast"),
        completed24h: s.completed24h,
        ...atLeastFact(s.atLeast, "completed24h", "completed24hAtLeast"),
        historyRecorded: s.historyRecorded,
        totalFailedJobs: definitions.summary.totalFailedJobs,
        ...flagFact(definitions.summary.totalFailedJobsAtLeast, "totalFailedJobsAtLeast"),
        topCluster: top
          ? {
              activityId: top.activityId,
              incidentType: top.incidentType,
              messageSignature: top.messageSignature,
              incidentCount: top.incidentCount,
              scannedIncidentCount: top.scannedIncidentCount,
              processDefinitionKeys: top.processDefinitionKeys,
              ...tenantedProcesses(top.processes),
            }
          : null,
      }
    },
  },
  incidents: {
    scope: "engine",
    needs: [],
    takes: [],
    start: (_, engine, ctx) => incidentsFeed.read({}, engine, ctx),
    facts: (_, data) => ({
      openRootIncidents: data.totalCount,
      ...(data.totalCountAtLeast === true ? { openRootIncidentsAtLeast: true } : {}),
      processCount: data.processCount,
      affectedActivityCount: data.affectedActivityCount,
      latestIncident: data.latestIncident,
    }),
  },
  "cluster-detail": {
    scope: "engine",
    needs: ["activityId", "incidentType"],
    takes: ["messageSignature"],
    start: (view, engine, ctx) =>
      clusterDetailFeed.read(
        {
          activityId: view.activityId,
          incidentType: view.incidentType,
          messageSignature: view.messageSignature,
          ...PAGE_0,
        },
        engine,
        ctx,
      ),
    // A cluster's lower bounds as facts of their own; Camunda 7's names none.
    facts: (_, data) => ({
      activityId: data.activityId,
      incidentType: data.incidentType,
      messageSignature: data.messageSignature,
      incidentCount: data.incidentCount,
      ...(data.incidentCountAtLeast === true ? { incidentCountAtLeast: true } : {}),
      scannedIncidentCount: data.scannedIncidentCount,
      lastHourCount: data.lastHourCount,
      ...(data.lastHourCountAtLeast === true ? { lastHourCountAtLeast: true } : {}),
      processDefinitionKeys: data.processDefinitionKeys,
      sampleMessage: clip(data.representativeMessage, 140),
    }),
  },
  "process-detail": {
    scope: "engine",
    needs: ["processDefinitionKey"],
    takes: ["tenantId", "focus"],
    start: (view, engine, ctx) =>
      processIncidentsFeed.read(
        { processDefinitionKey: view.processDefinitionKey, tenantId: view.tenantId },
        engine,
        ctx,
      ),
    // The tenant it read: the one asked for, else the one the key names; none left out. A
    // cluster's affected activities are counted over every version as Camunda 7 lists them, null
    // where unknown, its incident count and jobs without retries a lower bound where so flagged.
    facts: (view, data) => ({
      processDefinitionKey: data.processDefinitionKey,
      tenantId: data.tenantId,
      focus: view.focus,
      diagramVersion: data.diagramVersion,
      runningInstances: data.runningInstances,
      rootIncidentCount: data.incidentCount,
      ...(data.incidentCountAtLeast === true ? { rootIncidentCountAtLeast: true } : {}),
      failedJobs: data.failedJobs,
      ...flagFact(data.failedJobsAtLeast, "failedJobsAtLeast"),
      affectedActivities: data.activities?.length ?? data.affectedActivityCount ?? null,
    }),
  },
  "process-instances": {
    scope: "engine",
    needs: [],
    takes: ["processDefinitionKey", "businessKey", "variables"],
    // A list by an exact business key or variable conditions (#980) reads as the shared screens'
    // list on every dialect, its first page from the first row as a cluster's (`PAGE_0`).
    start: (view, engine, ctx) =>
      processInstancesFeed.read(
        {
          processDefinitionKey: view.processDefinitionKey,
          businessKey: view.businessKey,
          variables: view.variables === undefined ? undefined : [...view.variables],
          ...PAGE_0,
        },
        engine,
        ctx,
      ),
    // A count it stopped at is a lower bound, a fact of its own; a cluster's suspension null. The
    // filter it read: the exact business key and the conditions, as its answer echoes them.
    facts: (_, data) => ({
      processDefinitionKey: data.processDefinitionKey,
      ...listTenant(data.onlyTenant),
      businessKey: data.filters.businessKey,
      variables: data.filters.variables,
      totalCount: data.totalCount,
      ...instancesAtLeast(data, "totalCount"),
      withIncidentCount: data.withIncidentCount,
      ...instancesAtLeast(data, "withIncidentCount"),
      suspendedCount: data.suspendedCount,
      returnedCount: data.returnedCount,
    }),
  },
  "instance-detail": {
    scope: "engine",
    needs: ["processInstanceId"],
    takes: [],
    start: (view, engine, ctx) =>
      instanceDetailFeed.read({ processInstanceId: view.processInstanceId }, engine, ctx),
    // A cluster's lower bounds and unread diagram as facts of their own, and the incident in focus
    // where its incident opened here (`START_REROUTED`); Camunda 7's names none of them.
    facts: (view, data) => ({
      processInstanceId: data.instance.id,
      ...(view.incidentId === undefined ? {} : { incidentId: view.incidentId }),
      businessKey: data.instance.businessKey,
      processDefinitionKey: data.definitionKey,
      state: instanceState(data.instance),
      activeActivityIds: data.activeActivityIds,
      rootIncidentCount: data.incidentCount,
      ...flagFact(data.incidentCountAtLeast, "rootIncidentCountAtLeast"),
      openTaskCount: data.openTaskCount,
      ...flagFact(data.openTaskCountAtLeast, "openTaskCountAtLeast"),
      ...flagFact(data.diagramUnread, "diagramUnread"),
    }),
  },
  "incident-detail": {
    scope: "engine",
    needs: ["incidentId"],
    takes: [],
    start: (view, engine, ctx) =>
      incidentDetailFeed.read({ incidentId: view.incidentId }, engine, ctx),
    facts: (_, data) => ({
      incidentId: data.incidentId,
      incidentType: data.incidentType,
      activityId: data.activityId,
      processDefinitionKey: data.processDefinitionKey,
      processInstanceId: data.processInstanceId,
      businessKey: data.businessKey,
      incidentMessage: clip(data.incidentMessage, 160),
    }),
  },
  // A key's jobs span its every tenant, or the one `onlyTenant` names (null: none), beside the
  // key alone, as the tool checks.
  jobs: {
    scope: "engine",
    needs: [],
    takes: ["processDefinitionKey", "onlyTenant", "failedOnly"],
    start: ({ processDefinitionKey, onlyTenant, failedOnly }, engine, ctx) =>
      jobsFeed.read({ processDefinitionKey, onlyTenant, failedOnly, ...PAGE_0 }, engine, ctx),
    // A count a Camunda 8 cluster stopped at says so beside it, as the instance list's does.
    facts: (view, data) => ({
      processDefinitionKey: view.processDefinitionKey,
      ...listTenant(data.filters.onlyTenant),
      failedOnly: view.failedOnly === true ? true : undefined,
      totalCount: data.totalCount,
      ...flagFact(data.totalCountAtLeast, "totalCountAtLeast"),
      allCount: data.allCount,
      ...flagFact(data.allCountAtLeast, "allCountAtLeast"),
      failedCount: data.failedCount,
      ...flagFact(data.failedCountAtLeast, "failedCountAtLeast"),
    }),
  },
  history: {
    scope: "engine",
    needs: ["processInstanceId"],
    takes: [],
    start: (view, engine, ctx) =>
      historyTimelineFeed.read({ processInstanceId: view.processInstanceId }, engine, ctx),
    facts: (view, { processInstance, totalActivities, totalActivitiesAtLeast }) => ({
      processInstanceId: view.processInstanceId,
      found: processInstance !== null,
      state: processInstance?.state ?? null,
      processDefinitionKey: processInstance?.processDefinitionKey ?? null,
      startTime: processInstance?.startTime ?? null,
      endTime: processInstance?.endTime ?? null,
      totalActivities,
      ...flagFact(totalActivitiesAtLeast, "totalActivitiesAtLeast"),
    }),
  },
  board: {
    scope: "app",
    needs: ["board"],
    takes: [],
    start: (view, ctx) => boardFeed.read({ board: view.board }, ctx),
    facts: (view, data) => boardFacts(view.board, data),
  },
  // No feed of its own: the start is the boards the engine list names, which its widgets read.
  landing: {
    scope: "app",
    needs: [],
    takes: [],
    start: (_, { boards }) => Promise.resolve(landingDataOf(boards)),
    facts: (_, data, { engines }) => landingFacts(data, engines),
  },
}
