/** What the widgets render, not engine API types (those live in `@miragon/pulse-c7-client/types`). */
import type { IncidentRecovery } from "@miragon/pulse-c7-core"
import type { IncidentsDashboardFilters } from "./feed-contracts.js"
import type { BoardStartData, LandingStartData } from "./view-models.board.js"
import type { ClusterDetailData, EngineHealthData } from "./view-models.health.js"
import type { ProcessElementCounts } from "./view-models.flow.js"
import type { JobPanelData } from "./view-models.jobs.js"
import type { IncidentDetailData, IncidentRootCause } from "./view-models.incidents.js"

/**
 * A variable condition of an instance list (#980), as the feed and `engine_open_cockpit` take it
 * (`schemas/variable-conditions.ts`) and the shared screens' format names it: browser code keeps
 * its own shape, since the format is no widget's dependency.
 */
export interface VariableConditionData {
  readonly name: string
  readonly operator: "equals" | "notEquals" | "like" | "greaterThan" | "lessThan"
  readonly value: string
  readonly as?: "text" | "number" | "boolean" | "date" | "null" | undefined
}

/**
 * Page sizes the server and the widgets share: the start view is built with the size its widget
 * pages by, so the seed is always that widget's page 0.
 */
export const LIST_PAGE_SIZE = 50
export const HISTORY_PAGE_SIZE = 100

/** Counts span all versions: old versions keep running after a redeploy. */
/** One process of the overview's table: a key in one tenant, summed over its versions there. */
export interface DefinitionStat {
  /** Id of the latest version, the row's link target. */
  id: string
  key: string
  /** Its tenant, where it has one. */
  tenantId?: string
  /**
   * Where its key is deployed in other tenants too (other processes of the key): its instances
   * then open in its tenant, as its counts narrow; absent, a list of its key is its list.
   */
  sharesKey?: true
  name: string | null
  latestVersion: number
  instances: number
  /**
   * Jobs without retries over its versions; on a Camunda 8 cluster its open jobs whose retries ran
   * out (each holds an incident too), null where their count failed, never 0.
   */
  failedJobs: number | null
  /** `failedJobs` is a lower bound: a Camunda 8 cluster stopped counting. Camunda 7 leaves it out. */
  failedJobsAtLeast?: true
  /**
   * Open root incidents by type: a call activity's copy of a called instance's incident counts in
   * the called process, never here. Null where the engine counts none by type (a Camunda 8
   * cluster), whose count is `incidentCount`.
   */
  incidents: Array<{ incidentType: string; incidentCount: number }> | null
  /**
   * Where `incidents` is null, its open incidents (a cluster copies none), at least that many where
   * `incidentCountAtLeast` (the cluster stopped counting, or its incident scan holds more than its
   * list counts). Camunda 7's rows leave both out.
   */
  incidentCount?: number
  incidentCountAtLeast?: true
}

export interface CockpitDashboardData {
  summary: {
    /**
     * Deployed processes, each a key in one tenant (not versions). Null where a Camunda 8 cluster
     * lists no process to the server (none deployed, or a client without read rights), whose list
     * then says nothing, as `totalRunningInstances` and `totalIncidents` are; Camunda 7's counts.
     */
    totalDefinitions: number | null
    totalRunningInstances: number | null
    /**
     * Jobs without retries of every process; null where a Camunda 8 cluster lists no process to the
     * server or a count of its processes failed.
     */
    totalFailedJobs: number | null
    /** `totalFailedJobs` is a lower bound, a process's count is one. Camunda 7's leaves it out. */
    totalFailedJobsAtLeast?: true
    /**
     * Open root incidents of every process; a cluster's also those its incident scan holds of a
     * process its list lacks yet, as its health counts them (cluster-overview.ts).
     */
    totalIncidents: number | null
    /** `totalIncidents` is a lower bound, a process's count is one. Camunda 7's leaves it out. */
    totalIncidentsAtLeast?: true
  }
  definitions: DefinitionStat[]
  engineId?: string
}

export interface TaskData {
  id: string
  name: string | null
  assignee: string | null
  created: string
  due: string | null
  priority: number
  processDefinitionId: string
  processInstanceId: string
  taskDefinitionKey: string
  description: string | null
}

type TaskFormFieldSource = "form-data" | "manual"

/**
 * A value a form field offers (`<camunda:value id name>`): its `id`, which a completion submits and
 * the engine checks an enum field against, and its `name`, which the form shows.
 */
export interface TaskFormValue {
  id: string
  name: string
}

export interface TaskFormField {
  name: string
  type?: string
  label?: string
  defaultValue?: unknown
  suggestedValues?: TaskFormValue[]
  required?: boolean
  readonly?: boolean
  source: TaskFormFieldSource
}

export interface TaskFormSchema {
  taskId: string
  fields: TaskFormField[]
  /** The read of the current values failed: no field holds one, though the task may have them. */
  valuesUnread?: true
  /** The task's own form (embedded/external/Camunda Form), set only without form fields. */
  formKey?: string
  /** Key of a Camunda Form the task links (`camunda:formRef`), set only without form fields or formKey. */
  formRef?: string
}

/**
 * An open user task of the instance: Camunda 7's task row, or a Camunda 8 cluster's user task as
 * its instance waits at it, which names no task id, start or priority where the cluster gives none
 * (null) and which no write here completes.
 */
export interface OpenUserTask extends Omit<TaskData, "id" | "created" | "priority"> {
  id: string | null
  created: string | null
  priority: number | null
  /**
   * Null when the BPMN was unreadable: the form loads via `engine_get_task_form`, never as "no
   * form"; a cluster's task has none to read.
   */
  formSchema: TaskFormSchema | null
}

export interface ProcessInstanceRow {
  id: string
  businessKey: string | null
  /** Resolved, never parsed from a generated definition id (long keys): null when unresolvable. */
  processDefinitionKey: string | null
  /** The tenant of the version it runs on, where it has one: its process is the key in it. */
  tenantId?: string
  /** The name of the definition this instance runs on; null without one or unread. */
  processDefinitionName: string | null
  version: number | null
  suspended: boolean
  hasIncident: boolean
  /** When the instance started, from the history (enrichment): null when unread or unrecorded. */
  startTime: string | null
}

/**
 * The API family an engine speaks: `c7` the Camunda 7 REST API every route of the cockpit reads,
 * `c8` Camunda 8's Orchestration Cluster REST API, which the routes its mark serves read
 * (`ROUTE_DIALECTS`), the boards among them.
 */
export type EngineDialect = "c7" | "c8"

export interface CockpitEngineInfo {
  id: string
  /** Environment grouping for the two-stage picker (default environment when unconfigured). */
  environment: string
  /**
   * The dialect it speaks; absent on a refused profile, which no call reaches. Every route reads a
   * `c7` engine. Another dialect's engine the routes its mark serves read (`ROUTE_DIALECTS`); every
   * other route of it is one state that reads nothing (`BoardsOnlyEngineGate`).
   */
  dialect?: EngineDialect
  /**
   * Another dialect's: its web app (Operate on Camunda 8) from the profile's `cockpitUrl` as
   * written, http(s) only, never derived from the engine's `url`; absent without one.
   */
  webAppUrl?: string
  /** Another dialect's: the ids of the configured boards that name it, in the board files' order. */
  boards?: readonly string[]
  /**
   * Its profile refused, and why (the server's reason, which names keys only, never a value): its
   * row and card say so without a read, its view is that one state, which reads nothing either.
   */
  refused?: { readonly reason: string }
}

/**
 * Where the cockpit is: one route per section, with the ids that route reads. A board (`board`)
 * and the landing (`landing`) are app-level routes (`AppSection`): a board reads the engines its
 * file names, the landing lists the engines and the server's boards, never one engine of the
 * cockpit.
 */
export type CockpitView =
  | {
      section: "overview"
      /**
       * The processes with incident in focus, a place the web app's engine screen claims
       * (`?scope=incident`), which a board's drill opens only onto an engine the cockpit's incidents
       * do not read (`engineTargetOf`): the cockpit's own overview shows every process.
       */
      focus?: "incidents"
    }
  | { section: "incidents" }
  | {
      section: "cluster-detail"
      activityId: string
      incidentType: string
      messageSignature?: string
      label?: string
    }
  | {
      section: "process-detail"
      processDefinitionKey: string
      /** The process's tenant; without it the process the key names (`ProcessTenants`). */
      tenantId?: string
      focus?: "incidents"
      label?: string
    }
  | {
      section: "process-instances"
      processDefinitionKey?: string
      onlyTenant?: ListTenant
      /** The exact business key the list opens on (#980). */
      businessKey?: string
      /** The variable conditions the list opens on, all of which hold (#980). */
      variables?: readonly VariableConditionData[]
    }
  | {
      section: "instance-detail"
      processInstanceId: string
      /**
       * The root incident in focus, which a drill onto an incident of a Camunda 8 engine opens
       * (the cockpit's incident view reads Camunda 7 alone): a board's incident row, a cause's or an
       * activity's (#767 C7, `incidentPlaceOf`). The instance holds the incident, which a Camunda 8
       * cluster never copies to a caller, and opens on its incidents with that one first (#767 C5);
       * in the web app its instance screen claims the place.
       */
      incidentId?: string
      label?: string
    }
  | { section: "incident-detail"; incidentId: string; label?: string }
  | {
      section: "jobs"
      processDefinitionKey?: string
      onlyTenant?: ListTenant
      failedOnly?: boolean
    }
  | { section: "history"; processInstanceId: string }
  | { section: "board"; board: string; label?: string }
  | { section: "landing" }

export type CockpitSection = CockpitView["section"]

/**
 * The tenant a list of a key's runs (its instances, its jobs) is narrowed to (`onlyTenant`): the
 * runs in it, null for the runs in none; absent, the key spans every tenant. A process whose key
 * holds other processes opens its lists in its tenant, a process alone by its key, so a list shows
 * what the process's counts count. A name of its own: `tenantId` is a process's tenant on every
 * tool.
 */
export type ListTenant = string | null

/**
 * The sections of the app's own routes, which open no engine of the cockpit: a board reads the
 * engines its file names, the landing lists the engines and the server's boards.
 */
export type AppSection = "board" | "landing"

/** The overview's two widgets: the health verdict and the definitions table. */
interface CockpitOverviewData {
  health: EngineHealthData
  definitions: CockpitDashboardData
}

/**
 * Each route's data: exactly the payload its `*_data` feed returns for the route's first page; the
 * landing's, which has no feed of its own, the boards the engine list names.
 */
export interface CockpitStartData {
  overview: CockpitOverviewData
  incidents: IncidentsDashboardData
  "cluster-detail": ClusterDetailData
  "process-detail": ProcessIncidentsData
  "process-instances": ProcessInstancesData
  "instance-detail": InstanceDetailData
  "incident-detail": IncidentDetailData
  jobs: JobPanelData
  history: HistoryTimelineData
  board: BoardStartData
  landing: LandingStartData
}

/**
 * The start view of `engine_open_cockpit` and its data, one pair discriminated by the view's
 * section; the route seeds its feed with the data.
 */
export type CockpitStart = {
  [S in CockpitSection]: { view: Extract<CockpitView, { section: S }>; data: CockpitStartData[S] }
}[CockpitSection]

/** The app threads the chosen `engineId` into every nested call, so navigation ignores the default engine. */
export interface CockpitAppData {
  /**
   * Resolved engine id, or null when the user must pick (multiple engines, none selected) and on
   * an app route: a board, which reads the engines it names, and the landing.
   */
  engineId: string | null
  engines: CockpitEngineInfo[]
  /**
   * Where the cockpit opens, with that view's data; null exactly on the engine picker of a call
   * that named no view and resolved no engine, and on a page's start that failed (`startView`).
   */
  start: CockpitStart | null
  /**
   * Where a page opens the cockpit after its start of one engine's view failed for that engine
   * (`cockpitAfterFailedStart` of the widgets): the view without its data, which its route reads
   * itself, so the cockpit keeps its head over the failure. The server sends none.
   */
  startView?: CockpitView
}

/** A count of the instance list a Camunda 8 cluster may stop at (`ProcessInstancesData.atLeast`). */
export type InstancesCount = "totalCount" | "allCount" | "withIncidentCount"

/**
 * A page of the instance list. Camunda 7's builder counts every page and pages by offset; a Camunda
 * 8 cluster's mapper (#767 C3) counts its first page alone and pages by cursor (`next`), so a later
 * page's counts are null, as are the counts of a cluster that lists no process to the server. Every
 * key Camunda 7's sets keeps its meaning, and it sets neither null nor `atLeast` nor `next`.
 */
export interface ProcessInstancesData {
  /** Null → the engine-wide list (no definition scope). */
  processDefinitionKey: string | null
  /**
   * The tenant the key's list is narrowed to (null: none); absent where it spans every tenant. A
   * cluster's list of a key in several tenants asked without one reads the process its key names,
   * and names its tenant here.
   */
  onlyTenant?: ListTenant
  processDefinitionName: string | null
  /**
   * The version whose variable names the list's conditions offer (`engine_screen_variable_names_data`):
   * the latest of the process the list reads, in the tenant it is narrowed to or names, else the
   * one its key names on every surface, the same on every dialect and with or without conditions;
   * null for the engine-wide list, on a cluster's later page, and where it went unread, where the
   * list's entry offers no variable.
   */
  namesDefinitionId: string | null
  /** Total matching instances on the engine (may exceed `instances.length`); null where unread. */
  totalCount: number | null
  returnedCount: number
  /**
   * The All chip's count: every instance in the scope and search, no chip filter (the whole set,
   * not the page), whichever chip is on; null where unread.
   */
  allCount: number | null
  /**
   * The With incident chip's count: instances with an open incident in the scope and search; null
   * where unread.
   */
  withIncidentCount: number | null
  /**
   * The Suspended chip's count: suspended instances in the scope and search, whichever chip is on;
   * null where unread, always on a cluster, whose suspension Pulse does not count.
   */
  suspendedCount: number | null
  /**
   * The counts the engine stopped at, each a lower bound. Camunda 7's leaves it out, but on a list
   * by an exact business key or variable conditions, which counts as a cluster's.
   */
  atLeast?: readonly InstancesCount[]
  /**
   * The cursor of the page after this one (`after`), null on the last. Camunda 7's leaves it out,
   * but on a list by an exact business key or variable conditions, which pages as a cluster's.
   */
  next?: string | null
  instances: ProcessInstanceRow[]
  filters: {
    active?: boolean
    suspended?: boolean
    withIncidents?: boolean
    businessKeyLike?: string
    /**
     * The search box's term (business key fragment or whole id; on a cluster, and on a list by an
     * exact business key or variable conditions, a whole business key), when it replaced
     * `businessKeyLike`.
     */
    search?: string
    /** The exact business key (#980). */
    businessKey?: string
    /** The variable conditions, all of which hold (#980). */
    variables?: readonly VariableConditionData[]
  }
  /** When the page and its counts were read (ISO timestamp): the view's "As of". */
  fetchedAt: string
  engineId?: string
}

export interface VariableValue {
  value: unknown
  type?: string
  valueInfo?: Record<string, unknown>
  /**
   * The engine cut the value off, so `value` is its start (a Camunda 8 cluster's preview of a long
   * value). Camunda 7's leaves it out.
   */
  truncated?: true
  /**
   * A cluster's value as the cluster holds it, where parsing it changes it (a number past 2^53,
   * #842 S9), so its edit starts from every digit. Left out where `value` says it whole.
   */
  json?: string
}

/** c7-core's `incidentRecovery`; `none`: propagated from a called instance, cleared at its root cause. */
export type { IncidentRecovery }

/**
 * A cluster incident's remedy (#842 S6): the engine contract's retry of the incident by its id,
 * which sets its job's retries to 1 and then resolves it (`clusterRecovery`, c8-core's rule).
 */
export interface ContractRetryRecovery {
  action: "retry-incident"
}

export interface IncidentInstance {
  id: string
  processInstanceId: string
  /** The instance's business key, what the row names it by (else its short id); null without one or unread. */
  businessKey: string | null
  incidentType: string
  incidentMessage: string | null
  incidentTimestamp: string
  /** The element the incident occurred at; null when the engine names none. */
  activityId: string | null
  /**
   * The element's name in the instance's diagram; null without one or unread (an activity's
   * incident page leaves it null: its group names the activity).
   */
  activityName: string | null
  /**
   * Null where the engine offers no remedy: a cluster's incident a retry does not take, or one in a
   * called instance, whose own row offers it.
   */
  recovery: IncidentRecovery | ContractRetryRecovery | null
  /** Null without cockpitUrl or when scheme validation rejected it. */
  cockpitInstanceUrl: string | null
  /**
   * The root incident a copy of a called instance's incident stands for (`rootIdOfCopy`), which its
   * row opens; absent or null on a root incident.
   */
  rootIncidentId?: string | null
  /** A copy's root incident in a called instance; absent or null otherwise and where unread. */
  rootCause?: IncidentRootCause | null
}

export interface ActivityTree {
  id: string
  activityId: string
  activityName: string | null
  activityType: string
  childActivityInstances: ActivityTree[]
}

export interface InstanceDetailData {
  instance: {
    id: string
    definitionId: string
    businessKey: string | null
    suspended: boolean
    ended: boolean
  }
  /** The process's name, from the instance's diagram; null without one or unreadable. */
  processDefinitionName: string | null
  /**
   * The key the definition id names, resolved for a bare generated id (long keys); null when
   * that read fails (enrichment: no drill to the process, never the UUID as a key).
   */
  definitionKey: string | null
  /**
   * The tenant of the version it runs on, where it has one and it was read (enrichment): its
   * process is the key in that tenant.
   */
  tenantId?: string
  /**
   * The number of the version it runs on: a Camunda 8 cluster's from its definition (#767 C5),
   * Camunda 7's as its id names it or, for a bare generated id, its read by id (#348). Absent
   * where neither names one (that read failed).
   */
  definitionVersion?: number
  /** Null unread, and on a Camunda 8 cluster, which keeps no activity instances (`waits` instead). */
  activityTree: ActivityTree | null
  /** The variables of the instance's own scope, as Camunda 7 reads a process instance's. */
  variables: Record<string, VariableValue>
  /** The engine read fewer variables than the instance holds (a cluster's 1,000). Camunda 7's leaves it out. */
  variablesCut?: true
  /**
   * The variables are an ended instance's as Camunda 7's history keeps them, which below history
   * level audit is none: an empty map then counts nothing, never 0. Absent where the engine's
   * runtime or a cluster read them.
   */
  variablesFromHistory?: true
  /**
   * The instance that called this one at a call activity, from the history (as the webview reads
   * it); null for an instance nothing called, and unread (history level none, a failed read).
   */
  callerInstanceId: string | null
  /** When the instance started, from the history; null unread (history level none, a failed read). */
  startTime: string | null
  /**
   * The instance's open incidents (capped list; the total is `incidentCount`): its own root
   * incidents and, at a call activity, a copy for each root incident of the instances it called,
   * which leads on to that root (`rootCause`); on a cluster, which copies none, such a root
   * incident itself, shaped as that copy.
   */
  incidents: IncidentInstance[]
  /**
   * Its open incidents, a copy at a call activity included: one per root incident of its tree (its
   * own and those of the instances it called), so the root incidents of its tree.
   */
  incidentCount: number
  /** `incidentCount` is a lower bound: the cluster cut the incidents of the tree. Camunda 7's leaves it out. */
  incidentCountAtLeast?: true
  /** Null when unreadable; `BpmnDiagram` reads the XML by this id from `engine_bpmn_xml_data`. */
  diagramDefinitionId: string | null
  /**
   * The version's diagram could not be read (a version the cluster no longer answers): its view
   * says so. Camunda 7's leaves it out.
   */
  diagramUnread?: true
  activeActivityIds: string[]
  incidentActivityIds: string[]
  /** The instance's open user tasks (capped list; the total is `openTaskCount`). */
  openTasks: OpenUserTask[]
  openTaskCount: number
  /** `openTaskCount` is a lower bound: the cluster cut the waits. Camunda 7's leaves it out. */
  openTaskCountAtLeast?: true
  /**
   * Where a Camunda 8 cluster's instance and the instances it called wait, in the web app's words
   * (its instance screen's waits). Camunda 7's leaves it out: its activity tree shows its tokens.
   */
  waits?: InstanceWait[]
  /** When the server read the instance (ISO), for its bar's "As of"; absent in an older payload. */
  fetchedAt?: string
  engineId?: string
}

/** What a wait of a Camunda 8 cluster's instance waits for, in the web app's codes. */
type InstanceWaitKind =
  "userTask" | "workerTask" | "asyncContinuation" | "timer" | "message" | "signal" | "other"

/** Where an instance waits on a Camunda 8 cluster: its element, what for and since when. */
export interface InstanceWait {
  elementId: string
  /** The element's name, the instance's diagram's where the cluster names none; null without one. */
  elementName: string | null
  kind: InstanceWaitKind
  since: string | null
  /** A timer's or a user task's due date; null without one. */
  dueAt: string | null
  /** A user task's assignee; null unassigned or for another kind. */
  assignee: string | null
  /**
   * What it waits for, as the engine names it: a worker task's type, a message's or a signal's
   * name, another wait's words; null without one.
   */
  detail: string | null
  /** A worker task's or an async continuation's retries left; null unread or for another kind. */
  retriesLeft: number | null
  /** The called instance it waits in; null where it waits in this instance. */
  calledInstanceId: string | null
  /** A user task's task by its key (a job-worker user task's its job's); absent where unnamed. */
  taskId?: string
  /** A user task's priority; absent where the cluster names none (a job-worker user task). */
  priority?: number
}

interface ActivityData {
  /** The engine's activity instance; null where it names none (a cluster's path). */
  id: string | null
  activityId: string
  activityName: string | null
  /** The engine's activity type; null where it names none (a cluster's path). */
  activityType: string | null
  startTime: string
  endTime: string | null
  durationInMillis: number | null
  assignee: string | null
  taskId: string | null
  /** The step ended without completing; the engine's row carries it. */
  canceled?: boolean
}

interface HistoricProcessInstance {
  id: string
  /** The engine's row carries it; the history route's title names the instance by it. */
  businessKey?: string | null
  processDefinitionKey: string
  processDefinitionName: string | null
  /** Null where the engine names none (a cluster's instance without a start date). */
  startTime: string | null
  endTime: string | null
  durationInMillis: number | null
  /**
   * The engine's state: Camunda 7's (`ACTIVE`, `COMPLETED`, `EXTERNALLY_TERMINATED` …); a Camunda 8
   * cluster's `ACTIVE`, `SUSPENDED`, `COMPLETED` or `TERMINATED`.
   */
  state: string
}

export interface HistoryTimelineData {
  processInstance: HistoricProcessInstance | null
  activities: ActivityData[]
  totalActivities: number
  /** `totalActivities` is a lower bound: the cluster cut the path. Camunda 7's leaves it out. */
  totalActivitiesAtLeast?: true
  /**
   * A Camunda 8 cluster's: `activities` are the newest steps of its path, at most a page
   * (`HISTORY_PAGE_SIZE`), in start order, so the view pages none (the history query that pages a
   * Camunda 7 engine's reads that engine alone) and says how many of `totalActivities` it shows.
   * Camunda 7's, a first page, leaves it out.
   */
  newestSteps?: true
  /** Activities with an open incident on this instance, which the timeline marks; null when unread. */
  incidentActivityIds: string[] | null
  /** When the server read the history (ISO), for its bar's "As of"; absent in an older payload. */
  fetchedAt?: string
  engineId?: string
}

/** From the newest-first recency scan: facts it cannot vouch for are null, never a guess. */
interface IncidentActivityFacts {
  activityId: string
  /** Display name from the diagram; null without one (or for an activity only older versions have). */
  activityName: string | null
  /** Newest scanned failure message; null when the activity's incidents lie beyond the scan. */
  representativeMessage: string | null
  /** Null unless the scan holds ALL of the activity's incidents. */
  firstSeen: string | null
  /** Null when the activity's incidents lie beyond the scan. */
  latestIncident: string | null
}

/**
 * One activity and incident type of a process, the scope of its failure cluster (the cluster view
 * it opens): its root incidents. Its name comes from the diagram of its newest incident's version,
 * and its message is that incident's.
 */
export interface IncidentsDashboardActivity extends IncidentActivityFacts {
  incidentType: string
  /** This activity's root incidents within the scan (exact when the card is fully scanned). */
  scannedIncidentCount: number
}

/**
 * One process definition KEY with open root incidents. Every count spans all versions; a call
 * activity's copy of a called instance's incident counts in the called process.
 */
/** A card of the incidents dashboard: one process, a key in one tenant, summed over its versions. */
export interface IncidentsDashboardProcess {
  processDefinitionKey: string
  /** Its tenant, where it has one: the process is the key in it. */
  tenantId?: string
  processDefinitionName: string | null
  /**
   * Null where the list of processes lacks it and the incident scan holds only incidents of
   * versions the engine no longer answers of it (a Camunda 8 cluster's): no version of it is known.
   */
  latestVersion: number | null
  /**
   * Null where the list of processes lacks it while the incident scan holds its incidents (a
   * Camunda 8 cluster's, its list lagging behind the scan). Camunda 7's always counts.
   */
  runningInstances: number | null
  /** Exact open root incidents of the process (definition statistics, `rootIncidents=true`). */
  incidentCount: number
  /** `incidentCount` is a lower bound: a Camunda 8 cluster stopped counting. Camunda 7's omits it. */
  incidentCountAtLeast?: true
  /** How many of `incidentCount` the per-activity breakdown covers (the recency scan's share). */
  scannedIncidentCount: number
  /** Distinct activities; null unless the breakdown covers every root incident of the process. */
  affectedActivityCount: number | null
  /** Null when none of the process's root incidents is within the scan. */
  latestIncident: string | null
  cockpitUrl: string | null
  activities: IncidentsDashboardActivity[]
}

/** `provider.branding.displayName`; names the link into the engine's web app, never this app's "Cockpit". */
type EngineVendorInfo = { engineVendor: string }

export interface IncidentsDashboardData extends EngineVendorInfo {
  /**
   * The open root incidents of the processes shown, their cards' sum. Null, as `processCount` is,
   * where a Camunda 8 cluster lists no process to the server and its scan holds no incident (none
   * deployed, or a client without read rights): its empty lists say nothing. Camunda 7's counts.
   */
  totalCount: number | null
  /** `totalCount` is a lower bound: a card's count is one. Camunda 7's leaves it out. */
  totalCountAtLeast?: true
  processCount: number | null
  /** Null unless every card's breakdown is complete. */
  affectedActivityCount: number | null
  latestIncident: string | null
  processes: IncidentsDashboardProcess[]
  /** Hand-offs read the scope here: a filtered total is not the engine's. */
  filters: IncidentsDashboardFilters
  /** When the counts were read (ISO timestamp): the view's "As of". */
  fetchedAt: string
  engineId?: string
}

export interface IncidentsByProcess {
  processDefinitionKey: string
  /** Its tenant, where it has one: the process is the key in it. */
  tenantId?: string
  processDefinitionName: string | null
  incidentCount: number
  /** `incidentCount` is a lower bound: a Camunda 8 cluster stopped counting. */
  incidentCountAtLeast?: true
}

export interface ProcessIncidentsActivity extends IncidentActivityFacts {
  /** Exact open root incidents raised at this activity over every version of the process. */
  incidentCount: number
  /**
   * `incidentCount` is a lower bound: a Camunda 8 cluster stopped counting a container's own
   * incidents (#767 C7). Camunda 7 leaves it out.
   */
  incidentCountAtLeast?: true
}

/** One page of an activity's incident rows (engine_activity_incidents_data), of one process. */
export interface ActivityIncidentsData {
  processDefinitionKey: string
  /** The process's tenant, where it has one. */
  tenantId?: string
  activityId: string
  /** The requested page of its open root incidents, its multi-instance body's included, newest first. */
  incidents: IncidentInstance[]
  /**
   * On the first page, its open root incidents: the rows where that page holds them all, else as
   * its group counts them, never fewer than the rows and one more. Null on a later page (`after`),
   * which reads no total: a list's total is its first page's.
   */
  totalCount: number | null
  /** `totalCount` is a lower bound: a Camunda 8 cluster stopped counting. Camunda 7 leaves it out. */
  totalCountAtLeast?: true
  /** The cursor of the next page (the feed's `after`); null on the last. */
  next: string | null
  engineId: string
}

/**
 * One process, a key in one tenant: counts span all its versions; only the diagram is one
 * (`diagramVersion`, its latest). Its incidents are open root incidents: a call activity's copy of
 * a called instance's incident counts in the called process.
 */
export interface ProcessIncidentsData extends EngineVendorInfo {
  processDefinitionKey: string
  /** Its tenant, where it has one: the one the view was opened in, else the one the key names. */
  tenantId?: string
  /**
   * Where its key is deployed in other tenants too (other processes of the key): its counts are
   * then narrowed to its tenant and its versions, and its lists open in its tenant; absent, every
   * read is its key's, and so are its lists.
   */
  sharesKey?: true
  processDefinitionName: string | null
  diagramVersion: number
  /** Null when unreadable; `BpmnDiagram` reads the XML by this id from `engine_bpmn_xml_data`. */
  diagramDefinitionId: string | null
  cockpitUrl: string | null
  runningInstances: number
  /** Open root incidents of the process (definition statistics, `rootIncidents=true`). */
  incidentCount: number
  /** `incidentCount` is a lower bound: a Camunda 8 cluster stopped counting. Camunda 7 leaves it out. */
  incidentCountAtLeast?: true
  /**
   * Jobs with no retries left, over every version of the process; on a Camunda 8 cluster its open
   * jobs whose retries ran out, null where their count failed, never 0.
   */
  failedJobs: number | null
  /** `failedJobs` is a lower bound: a Camunda 8 cluster stopped counting. Camunda 7 leaves it out. */
  failedJobsAtLeast?: true
  /** Activities in the diagram; null when the diagram is unavailable. */
  totalActivityCount: number | null
  /**
   * Numerator of `totalActivityCount`; `activities` may hold more (only older versions have them).
   * Null when the diagram is unavailable, or on a cluster where a container left undivided may
   * hold incidents of its own.
   */
  affectedDiagramActivityCount: number | null
  /**
   * A Camunda 8 cluster's activities with an open root incident of the process over every version,
   * as Camunda 7 lists them in `activities` (so it may exceed `affectedDiagramActivityCount`: only
   * older versions have the rest), from its counts per element; null where those were not read or
   * a container left undivided may hold incidents of its own. Camunda 7 leaves it out.
   */
  affectedActivityCount?: number | null
  latestIncident: string | null
  /**
   * Null where a Camunda 8 cluster's counts per element were not read for the process alone, from
   * which its incidents per activity are told (#767 C7).
   */
  activities: ProcessIncidentsActivity[] | null
  /**
   * A Camunda 8 cluster's counts per element (#767, slice C4), which its diagram and its "Running"
   * draw; null where they were not read for the process alone. Absent on Camunda 7, whose flow
   * reads them from engine_activity_statistics_data.
   */
  elements?: ProcessElementCounts | null
  /** Read only for the empty state, to jump to where incidents are; null when not read. */
  siblingsWithIncidents: IncidentsByProcess[] | null
  /** When the server read these numbers (ISO), for the view's "As of"; absent in an older payload. */
  fetchedAt?: string
  engineId?: string
}

// Re-exported so every consumer keeps one import path.
export type * from "./view-models.health.js"
export type * from "./view-models.jobs.js"
export type * from "./view-models.flow.js"
export type * from "./view-models.incidents.js"
