/**
 * @miragon/pulse-c7-core: the workflow domain of the Camunda 7 REST API family (Operaton, CIB
 * seven, Camunda 7), and the one home of its pure engine REST rules (dates, filters, sorting,
 * variable writes and typing, incident recovery, the root incident, the multi-instance body, raw
 * variable reads, the missing resource) and of its routes: the route of each operation c7-core
 * sends (`CORE_ROUTES`, the whole table under `@miragon/pulse-c7-core/routes`), generated from the
 * one spec, which request a route is (`routeOf`), whether it only reads (`intentOf`), a transport
 * over routes (`routedTransport`) and the engine failure of an error answer (`failureOf`). The root
 * cause of a failure text is the rule of the engine family's neutral core (`RootCauses` of
 * @miragon/pulse-engine-core, its one runtime dependency), which `causeOf` applies. The migration
 * planning rules (`definitionsAtVersion`, `proposeMigrationPlan`, `checkMigrationPlan`,
 * `migrationInstructions`) are the one home of a plan's requests and bodies, for the CLI's plan
 * file and the contract's `MigrationReader` alike; an answer they cannot read fails as the reason
 * `unexpected-answer`. The definition statistics (`readDefinitionStatistics`, `statisticsByKey`,
 * `statisticsByProcess`) are the one read and fold of a process key's numbers and a process's, a
 * key in one tenant, for the status triage, the contract's processes and the MCP server's views
 * alike. Runs on a caller's `EnginePort`; returns data and
 * throws `WorkflowError` reasons, and names no command, flag or tool: next steps and error reasons
 * are structured, the caller words them. The pure rules behind these functions that only tests
 * reach are exported from `@miragon/pulse-c7-core/testing`.
 */

export {
  type EngineFailure,
  type EnginePort,
  type EngineProblem,
  type EngineTransport,
  type ListResult,
  type OperationInput,
  type PlannedRequest,
  type PlannedWrite,
  type Query,
  createEnginePort,
  failureOf,
  isMissing,
  isOutcomeUnknown,
  isUnknownEndpoint,
  PARALLEL,
  Slots,
} from "./port.js"
export {
  type Effect,
  intentOf,
  type Route,
  type RouteIntent,
  type RouteMethod,
  routeOf,
  type Routes,
} from "./route.js"
export { CORE_ROUTES } from "./core-routes.js"
export { routedTransport, type RoutedWire } from "./routed-transport.js"
export { type IdRequest, listByIds, queryInput } from "./requests.js"
export { isWorkflowError, WorkflowError, type WorkflowErrorReason } from "./errors.js"
export {
  amount,
  compareText,
  compareTime,
  definitionKeyOf,
  field,
  num,
  type Rec,
  records,
  str,
} from "./records.js"
export {
  type DateInputReading,
  earliestEngineDate,
  ENGINE_DATE_INPUT_FORMS,
  engineDateInput,
  engineDateMillis,
  engineTime,
  isEngineDateInput,
  latestEngineDate,
  OFFSET_REQUIRED,
  toEngineDate,
  toOptionalEngineDate,
  UTC_WITHOUT_OFFSET,
} from "./dates.js"
export { engineSorting, historySorting, INSTANCE_HISTORY_ORDER } from "./sorting.js"
export {
  complementaryFlags,
  engineKeyList,
  engineLike,
  tenantBody,
  type TenantBody,
  tenantPortQuery,
  type TenantPortQuery,
  tenantQuery,
  type TenantQuery,
  trueOnly,
} from "./filters.js"
export {
  autoTypedValue,
  type EngineVariableInput,
  toEngineVariable,
  toEngineVariables,
} from "./variable-writes.js"
export { variableChangeBody } from "./variable-change.js"
export { RAW_VARIABLES, RAW_VARIABLES_QUERY } from "./variables.js"
export {
  BUILT_IN_INCIDENT_TYPES,
  incidentRecovery,
  type IncidentRecovery,
} from "./incident-recovery.js"
export { isRootIncident, rootIdOfCopy } from "./root-incident.js"
export {
  elementOfActivity,
  isMultiInstanceBody,
  multiInstanceBodyOf,
} from "./multi-instance-body.js"
export { mapLimit } from "./util.js"
export { formatDuration } from "./durations.js"
export { causeOf } from "./cause.js"
export { MESSAGE_SIGNATURE_LENGTH, messageSignature } from "./message-signature.js"
export {
  type CauseFields,
  causeKeyOf,
  criticalIncidentsRule,
  DEFAULT_VERDICT_THRESHOLDS,
  engineVerdict,
  type IncidentCauseKey,
  largestCause,
  type OutsideAnyProcess,
  type RootIncidentCounts,
  rootIncidentCounts,
  type VerdictIncident,
  type VerdictIncidents,
  type VerdictInput,
  type VerdictThresholds,
} from "./verdict.js"
export type {
  AdvanceInput,
  AdvanceOption,
  Candidate,
  ChildView,
  DefinitionView,
  EndedInstance,
  IncidentCause,
  IncidentView,
  InstanceData,
  InstanceState,
  InstanceView,
  ItemStep,
  ItemWait,
  NextStep,
  Selection,
  TimelineEntry,
  TimelineIncident,
  TreeNode,
  TypedValue,
  WaitKind,
  Waited,
  WaitState,
} from "./types.js"
export { checkSelection, selectInstance, selectionRequests } from "./select.js"
export {
  CAUSE_OPERATIONS,
  historicScopeVariables,
  type InspectOptions,
  inspectInstance,
  instanceRequests,
  isGone,
  loadInstance,
  loadView,
  MAX_STACKTRACE_LINES,
} from "./inspect.js"
export { endedInHistory } from "./snapshot.js"
export { activeTree, type InstanceTree } from "./tree.js"
export { callingRoot } from "./calling-root.js"
export { timelineOf } from "./timeline.js"
export { waitId } from "./waits.js"
export { byActivity, isAdvanceable, isSuspendedJob, itemStep } from "./next.js"
export {
  type DefinitionRow,
  type DefinitionStatisticsRow,
  definitionStatisticsOf,
  type ProcessStatistics,
  readDefinitionStatistics,
  type StatisticsOptions,
  statisticsByKey,
  statisticsByProcess,
  type TenantProcessStatistics,
} from "./definition-statistics.js"
export type {
  DefinitionStatus,
  GroupStep,
  IncidentGroup,
  JobStatus,
  TopicStatus,
} from "./status.js"
export type { EngineStatus, Finding, FindingStep, Severity } from "./findings.js"
export {
  readStatus,
  type StatusData,
  type StatusDeps,
  type StatusOptions,
  statusRequests,
} from "./engine-status.js"
export {
  type Condition,
  conditionLabel,
  decide,
  EXECUTABLE,
  type Measurement,
  measure,
  parseCondition,
  type Probe,
  type Verdict,
} from "./conditions.js"
export { poll, type PollResult, type PollTiming } from "./poll.js"
export {
  countWithIncident,
  type IncidentScope,
  instancesWithIncident,
  type InstanceWithIncident,
  LISTED_WITH_INCIDENT_MOST,
  unrecordedIncidents,
  WITH_INCIDENT,
  type WithIncidentListing,
  withIncidentAmong,
  withIncidentBody,
  withIncidentByVersion,
} from "./with-incident.js"
export {
  countSearchedInstances,
  type InstanceBodyFilters,
  type InstanceBodyReads,
  type InstanceOrQuery,
  type InstanceSearchBody,
  type InstanceWindow,
  pageSearchedInstances,
  type SearchedInstances,
  searchedInstances,
} from "./searched-instances.js"
export {
  checkMigrationPlan,
  type DefinitionAtVersion,
  type DefinitionsAtVersion,
  definitionsAtVersion,
  definitionsAtVersionRequest,
  type ElementPair,
  type MigrationInstruction,
  migrationInstructions,
  type PlanCheckProblem,
  type PlannedMigration,
  type ProposedMigrationPlan,
  proposeMigrationPlan,
  type VersionQuery,
} from "./migration-plans.js"
export {
  checkRetryCount,
  executeWrite,
  missingRoots,
  type PlanEntry,
  planRetry,
  retriesWrite,
  type RetryFilter,
  retryEffect,
  type RetryMode,
  retryMode,
  retryPlanView,
  type SkipStep,
} from "./retry-plan.js"
export {
  advanceSteps,
  checkAdvanceInput,
  checkLock,
  checkOptions,
  checkSuspended,
  chooseWait,
} from "./advance-plan.js"
