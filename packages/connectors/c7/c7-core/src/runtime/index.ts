/**
 * @miragon/pulse-c7-core/runtime: the reads of the engine contract (`ProcessRuntime` of
 * @miragon/pulse-engine-core) for a surface of the Camunda 7 REST family, over its `EnginePort`:
 * `C7Runtime` answers every one of them, a surface's wire failures in the surface's words, with
 * one reader per question (the engine, its processes, the counts on a diagram, the processes a
 * version calls, its instances and their count, a version's variable names, an instance's detail
 * and its own variables, the open incidents and an incident's details, the jobs and their count,
 * those without retries apart, the open user tasks and their count, oldest first, a bulk
 * operation and its failures, a migration's plan and its check), and beyond the contract the
 * counts on a diagram with each element's jobs without retries for the MCP server's process flow,
 * the page of the incident search with the engine's row of each incident for its page of an
 * activity's incidents, and the running
 * instances by id or business key from the runtime for the web app's search on an engine whose history misses them. Beside it the reads a surface's commands check before they write (the
 * activity instance tree a move cancels a token of, the history's instances a migration still
 * finds running, a batch's statistics and history for a Stop), `JsonView`, the checked reads of an
 * engine answer, which fail an unusable one as `RuntimeError("unexpectedResponse")`, the one
 * engine id rule (`isEngineId`) and the rules of the instance search's cursor, an offset
 * (`isOffsetCursor`), of the incident search's, with an element or without (`isIncidentCursor`),
 * and of the job search's (`isJobCursor`), and the cap a surface that serves many callers puts on a
 * count by variable conditions (`VARIABLE_COUNT_MOST`). An entry of its own, so a bundle that answers no
 * contract (the CLI's) never carries it.
 */

export {
  type ActivityInstanceRow,
  findActivityTree,
  type TransitionInstanceRow,
} from "./activity-tree.js"
export {
  type BatchStatisticsRow,
  findHistoricBatch,
  type HistoricBatchRow,
  readBatchStatistics,
} from "./batches.js"
export { C7Runtime, type C7RuntimeOptions } from "./c7-runtime.js"
export type { ElementStatisticsWithFailedJobs } from "./element-statistics-reader.js"
export { isEngineId } from "./engine-ids.js"
export { isIncidentCursor } from "./incident-search.js"
export { isJobCursor } from "./job-search.js"
export type { IncidentWithRow, RootIncidentRow } from "./root-incidents.js"
export type { InstanceDetailWithCauses } from "./instance-detail-reader.js"
export {
  type HistoricInstanceQuery,
  type HistoricInstanceRow,
  readHistoricInstances,
} from "./historic-instances.js"
export { JsonView } from "../json-view.js"
export { VARIABLE_COUNT_MOST } from "./instance-search.js"
export { isOffsetCursor, type OffsetWindow } from "./offset-paging.js"
export type { RunningFinds } from "./running-finder.js"
export type { WithIncidentCounting, WithIncidentPath } from "./with-incident-per-version.js"
