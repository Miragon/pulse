/**
 * The process flow's view models (`engine_activity_statistics_data`): what runs at each element of
 * one process now ("Running") and what the instances started in a window passed there
 * ("Throughput"), a process being a key in one tenant; a Camunda 8 cluster's counts per element.
 */

/**
 * One element of a process right now, summed over every version of the process, as the shared
 * process screen counts a version's elements (its badges).
 */
export interface ActivityStatisticsActivity {
  activityId: string
  /** Its name in the drawn diagram; null when the diagram does not name it or is unreadable. */
  activityName: string | null
  /** False when only older versions have it, so the drawn diagram cannot show it; null when the diagram is unreadable. */
  inDiagram: boolean | null
  /** Tokens at the element now, without those a root incident raised there holds. */
  running: number
  /** Jobs there with no retries left. */
  failedJobs: number
  /**
   * Open user tasks there, as `engine_activity_counts` counts them in the process's runs (#941):
   * none read where nothing may wait for one; null where a count failed, an enrichment of the view
   * that leaves the other counts as read.
   */
  openTasks: number | null
  /** Open root incidents raised there, every type. */
  incidents: number
  /**
   * Open incidents of the instances a call activity called (the copies it holds of their root
   * incidents): shown apart and quiet, never part of the incident count.
   */
  incidentsInCalledInstances: number
}

/**
 * What runs at each element of a process now (engine_activity_statistics_data): every deployed
 * version of the process (a key in one tenant) is read and summed per element, drawn on its latest
 * version's diagram.
 */
export interface ActivityStatisticsData {
  processDefinitionKey: string
  /** The process's tenant, where it has one. */
  tenantId?: string
  source: "runtime"
  /** The version the elements are drawn on: the process's latest, as the process view's. */
  diagramDefinitionId: string | null
  diagramVersion: number
  /** Deployed versions of the process, every one read: the version scope the counts name. */
  versionCount: number
  /** Elements with anything there, most running first. */
  activities: ActivityStatisticsActivity[]
  engineId: string
}

export interface ActivityThroughputActivity {
  activityId: string
  /** Its name in the drawn diagram; null when the diagram does not name it or is unreadable. */
  activityName: string | null
  /** False when only older versions have it, so the drawn diagram cannot show it; null when the diagram is unreadable. */
  inDiagram: boolean | null
  /** The window's instances' finished activity instances there (canceled included): the heat. */
  passed: number
  /** Their activity instances still open there. */
  running: number
  /** Of the finished, the canceled ones. */
  canceled: number
}

/**
 * What the instances started in the window passed at each element (engine_activity_statistics_data,
 * `source: "history"`): a cohort, so an instance started before the window counts nowhere, read
 * from the engine's history per version that started any, summed onto the latest diagram.
 */
export interface ActivityThroughputData {
  processDefinitionKey: string
  /** The process's tenant, where it has one. */
  tenantId?: string
  source: "history"
  /** The version the elements are drawn on: the process's latest, as the process view's. */
  diagramDefinitionId: string | null
  diagramVersion: number
  /** Deployed versions of the process. */
  versionCount: number
  /** The versions that started an instance in the window: the version scope the counts name. */
  versionsRead: number
  /** The window's start (ISO), on the hour; now when the window has 0 days. */
  startedAfter: string
  /**
   * The window in days: 30, or the shorter history time to live of a version that ran in it or
   * could have (deployed since its start, or the latest then); 0: the engine keeps no history of
   * the process, and nothing was read.
   */
  windowDays: number
  /** True when a version's history time to live cut the window below 30 days. */
  cappedByHistoryTimeToLive: boolean
  /** Instances started in the window, over the versions read. */
  instanceCount: number
  /**
   * The process's instances started in the window on no version read: older versions past the
   * counted ones, or history a deleted deployment left. Not in any figure; the view says how many.
   */
  uncountedInstances: number
  /** False: the engine writes no history; null: unknown. Asked only when the window holds no instance. */
  historyRecorded: boolean | null
  /** When the engine was read (ISO): the server answers from that read for up to an hour. */
  readAt: string
  /** Elements the window's instances passed, most passed first. */
  activities: ActivityThroughputActivity[]
  engineId: string
}

/**
 * One element of a Camunda 8 cluster's process, summed over the versions that run something, as
 * `engine_activity_counts` counts it (#767, slice B2): what the engine contract holds, its jobs
 * without retries (#841 J6) and open user tasks (U3) among them, and where the cluster left a
 * container undivided, its incidents together and their split unknown.
 */
export interface ProcessElementRow {
  activityId: string
  /** Its name in the diagram counted on; null where the diagram does not name it. */
  activityName: string | null
  /** False where only another version has it; null where the diagram could not be read. */
  inDiagram: boolean | null
  /** Tokens without those a root incident raised here holds; a lower bound where `undivided`. */
  running: number
  /** Open root incidents raised here; where `undivided`, every incident it holds, together. */
  incidents: number
  /** Open incidents of the instances it called; null where `undivided`. */
  incidentsInCalledInstances: number | null
  /**
   * Open jobs without retries here: none read where it shows no incident raised here; null where
   * a count failed, an enrichment of the view that leaves the other counts as read.
   */
  failedJobs: number | null
  /** Set where `failedJobs` is a lower bound: the cluster stopped counting, or a job named none. */
  failedJobsAtLeast?: true
  /**
   * Open user tasks here (#841 U3): none read where nothing may wait for one; null where a Camunda
   * user task runs a token while the cluster lists no task there, or where a count failed.
   */
  openTasks: number | null
  /** Set where `openTasks` is a lower bound: the cluster stopped counting. */
  openTasksAtLeast?: true
  /** Set where the cluster left the container undivided in a version counted. */
  undivided?: true
  /** Where `undivided`, the root incidents known to be raised here. */
  ownIncidentsAtLeast?: number
}

/**
 * A count on an element in the shared screens' diagram form (`BadgeCountData`, which the server
 * builds and a view draws as it comes): its kind, its number, the instance list's scope it names, a
 * lower bound, and an undivided container's incidents together, which draw as the quiet badge.
 */
interface ProcessBadgeCount {
  kind: "incidents" | "incidentsInCalledInstances" | "running"
  count: number
  scope?: "running" | "withIncident"
  atLeast?: true
  undivided?: true
}

/** An element's badges and whether a root incident of its own outlines it. */
interface ProcessElementDecoration {
  elementId: string
  counts: readonly ProcessBadgeCount[]
  incident: boolean
}

/**
 * A Camunda 8 cluster's counts per element of one process, a key in one tenant (#767, slice C4):
 * `engine_activity_counts`' answer for it, its badges in the shared screens' diagram form.
 */
export interface ProcessElementCounts {
  /** The version whose diagram the counts are placed on: the latest their own read found. */
  definitionId: string
  version: number
  /** The versions summed. */
  versionsCounted: number
  /** Each element's badges and outline, an undivided container's incidents one quiet badge. */
  decorations: readonly ProcessElementDecoration[]
  /** The elements with anything there, the most loaded first. */
  activities: ProcessElementRow[]
}
