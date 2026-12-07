/**
 * The open jobs a filter names that name no element (#841, slice J6, decision 5): on 8.9 with
 * Elasticsearch or OpenSearch a cluster's exporter clears a failed job's element, so a count of an
 * element's jobs misses such a job, and a process or version that holds one counts each element a
 * lower bound. On a cluster one count of c8-core's runtime by `elementId $exists: false` (its
 * `elementId: null`, a filter of its own ahead of the contract, which J2's engine test runs on
 * 8.9.28 and 8.10.9); through any other runtime of the engine contract, whose filter names no such
 * job, a walk of its search of the filter's jobs, counting the rows that name none. Of the engine
 * module's shipped code only src/lib/engine imports c8-core.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import type { JobCount, JobFilter, ProcessRuntime } from "@miragon/pulse-engine-core"

/** The rows a page of the walk asks for. */
const WALK_PAGE = 1000

/** The rows of the search of `filter` that name no element, walked to its last page. */
async function walkedWithoutElement(runtime: ProcessRuntime, filter: JobFilter): Promise<JobCount> {
  let count = 0
  let page = await runtime.searchJobs(filter, { limit: WALK_PAGE })
  count += page.items.filter(({ elementId }) => elementId === undefined).length
  while (page.next !== undefined) {
    page = await runtime.searchJobs(filter, { limit: WALK_PAGE, after: page.next })
    count += page.items.filter(({ elementId }) => elementId === undefined).length
  }
  return { count }
}

/**
 * The open jobs `filter` names (it names no element) that name no element, read through
 * `runtime`: a lower bound where the cluster stopped counting.
 */
export function countJobsWithoutElement(
  runtime: ProcessRuntime,
  filter: Omit<JobFilter, "elementId">,
): Promise<JobCount> {
  if (runtime instanceof C8Runtime) return runtime.countJobs({ ...filter, elementId: null })
  return walkedWithoutElement(runtime, filter)
}
