import type { ConformanceHarness } from "./harness.js"

export interface ConformanceCase {
  readonly name: string
  run(harness: ConformanceHarness): Promise<void>
}

export const CASE = {
  engineDescribesItself: "engine: describes itself with a product and a version",
  unreachableEngine: 'errors: an unreachable engine fails as RuntimeError "unreachable"',
  definitionsLatestVersion: "definitions: one summary per process, carrying its latest version",
  definitionsCounts: "definitions: counts running instances and instances with an incident",
  versionsCounts: "versions: one summary per version with its own counts, newest first",
  definitionsIncidents:
    "definitions: count the open root incidents over every version, exactly, never a copy in a caller",
  versionsIncidents:
    "versions: count the open root incidents of each version, exactly, never a copy in a caller",
  diagramOfVersion: "diagram: the XML of a version contains its elements, unknown is undefined",
  statisticsPerVersion: "statistics: address one version, never the whole process",
  statisticsDisjoint:
    "statistics: an element with an incident raised there is not also counted as active",
  statisticsCalledIncidents:
    "statistics: split incidents raised here from those in called instances",
  callsResolveTheCalledVersion:
    "calls: a call activity names the process it calls and the deployed version it starts",
  instancesByVersionAndLifecycle: "instances: filter by version and lifecycle",
  instancesAcrossVersions: "instances: filter by process across versions",
  instancesWithIncident: "instances: filter and flag instances with an incident",
  instancesEndedByBusinessKey: "instances: find an ended instance by business key",
  instancesByExactBusinessKey:
    "instances: a business key matches whole, never as a part of a longer one",
  instancesByActiveElement:
    "instances: filter by the element they wait at, also before an asynchronous task",
  instancesPaging: "instances: pages without gaps or duplicates",
  instancesPagesFull:
    "instances: every page but the last holds its limit, with an incident and without one",
  instancesListedWhole: "instances: a listing the engine reads whole names no page a part",
  instancesNewestFirst: "instances: the newest come first, in the same order on every read",
  instancesUtcTimestamps: "instances: timestamps are ISO-8601 in UTC",
  instancesCounted: "instances: counts agree with the search",
  instancesNeverBelowZero:
    "instances: no count is below 0, in any scope, lifecycle or incident filter",
  instancesByIds: "instances: filter by up to 1000 instance ids",
  instancesStartedWithin:
    "instances: a window around their starts holds a scope's instances, one wholly before or after them none, counted alike",
  instancesWindowBounds:
    "instances: a window holds what started at its after bound, never what started at its before bound",
  instancesEndedWithin:
    "instances: a window of ends holds the ended instances alone, never a running one",
  variablesEquals: "variables: equals finds the instances holding the value",
  variablesNotEquals: "variables: not equals skips instances without the variable",
  variablesNumbers: "variables: numbers compare as numbers, never as text",
  variablesDates: "variables: dates compare as points in time, never as text",
  variablesNull: "variables: null finds a variable without a value, not a missing one",
  variablesLike: "variables: like reads * as any text and every other character literally",
  variablesAllHold: "variables: an instance matches only when all conditions hold",
  variablesEnded: "variables: ended instances match by their variables",
  variablesAnyScope: "variables: a variable local to an element matches too",
  variablesUnknownName: "variables: an unknown variable name matches nothing",
  variablesNamed:
    "variables: a version names the variables of its instances once each, the most held first",
  variablesEmpty: "variables: an empty list of conditions constrains nothing",
  variablesOwnScope:
    "variables: an instance's own variables are its scope's alone, each once and whole, never one local to an element",
  variablesOfEndedInstance:
    "variables: an instance's own variables outlast its end, a named one too",
  variablesOneByName:
    "variables: an instance's own variable asked for by its name comes alone and whole, as its list holds it, an unknown name or one of another scope none",
  variablesOfUnknownInstance:
    "variables: an instance's own variables read for an unknown instance are undefined, by a name too",
  detailUnknown: "detail: an unknown instance is undefined",
  detailUserTask: "detail: a user task wait state with the instance variables",
  detailIncident: "detail: an incident at the failing element",
  detailCalledInstance: "detail: an incident in a called instance is reported once, at its origin",
  detailWaitsAcrossCalledInstances:
    "detail: wait states span the called instances and name the instance that waits",
  detailEnded: "detail: an ended instance has no wait states and no incidents",
  detailPath:
    "detail: the path lists the elements an instance went through in start order, open ones without an end",
  detailVariableKinds: "detail: every variable of a running instance names its kind",
  detailElementScope: "detail: a variable local to an element names that element as its scope",
  detailListsWhole:
    "detail: each list says on its own whether the engine cut it, never one it holds whole",
  detailUserTaskNamesItsTask:
    "detail: a user task wait names the open task the instance's task search lists there, its id and creation, its priority where it names one, or a task the search cannot list where it lists a part",
  detailWaitNamesItsJob:
    "detail: the waits of an instance and of those it called name the jobs each one's job search lists, each once by its id, at the element a job names",
  incidentsRootOnly: "incidents: only root incidents are listed",
  incidentsFiltered: "incidents: filter by process and by instance",
  incidentsNameTheirVersion: "incidents: each incident names the version it was raised in",
  incidentsNewestFirst: "incidents: the newest come first, in the same order on every read",
  incidentsPaging:
    "incidents: pages without gaps or duplicates, every page but the last holds its limit",
  incidentDetailsComplete: "incidents: details are complete, unknown is undefined",
  incidentDetailsNameRootCause:
    "incidents: details name their root cause in one line and point at a line of their text",
  incidentsRaisedWithin:
    "incidents: a window around their raise holds a scope's open incidents, one wholly before or after them none",
  incidentsWindowBounds:
    "incidents: a window holds what was raised at its after bound, never what was raised at its before bound",
  incidentsShareTheirType:
    "incidents: the world's two incidents, one at each failing element, carry one and the same type",
  incidentsByElement:
    "incidents: filter by element, exactly the root incidents raised there, none at a call activity for an instance it called",
  incidentsByType:
    "incidents: filter by type, exactly those of the type asked for, none of a type no incident has",
  incidentsCounted: "incidents: a count agrees with a walk of the search, exactly, in every scope",
  incidentById:
    "incidents: an incident by its id is the one the search lists, an unknown one undefined",
  jobsWithoutRetries:
    "jobs: the jobs without retries are ORD-1002's and that of the instance DSP-3001 called, exactly, in every scope, none at the call activity",
  jobsNameTheirPlace:
    "jobs: a job without retries names its instance, its version, the element it waits at and no retries left",
  jobsCounted:
    "jobs: a count agrees with a walk of the search, exactly, in every scope, every page but the last full and the pages in the order of one, jobs of equal retries by id",
  tasksOpen:
    "tasks: the open user tasks are ORD-1001's and ORD-2001's at the review, exactly, in every scope, none of an ended instance or another process",
  tasksNameTheirPlace:
    "tasks: an open task names its instance, its version and the element of the instance's user task wait",
  tasksNameTheirAssignee:
    "tasks: an open task names the assignee its user task assigns it, as the instance's user task wait does",
  tasksCounted:
    "tasks: a count agrees with a walk of the search, exactly, in every scope, oldest first, every page but the last full and the pages in the order of one",
  tasksListedWhole: "tasks: a listing the engine reads whole names no page a part",
  verdictOfTheWorld:
    "verdict: the world's open root incidents judge it a warning by the default thresholds",
  verdictAtTheWorldsCounts:
    "verdict: thresholds at the world's counts judge it critical, one above them a warning",
  migrationProposal:
    "migration: the proposal between two versions maps the elements where tokens wait and checks clean",
  migrationCheck: "migration: the check names the mapping between incompatible elements",
} as const

export type CaseName = (typeof CASE)[keyof typeof CASE]
