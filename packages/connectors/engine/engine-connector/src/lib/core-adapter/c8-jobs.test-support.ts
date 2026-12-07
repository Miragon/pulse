/**
 * The cockpit's jobs on a real Camunda 8 cluster (slice J4 of #841), the check
 * c8-runtime.engine.test.ts runs on its seeded read world through `engine_open_cockpit` and the
 * jobs' feed, before the job world is seeded: the kit's two jobs without retries (ORD-1002's at its
 * charge and that of the label instance DSP-3001 called, the `jobs:` laws), both segments counted
 * as the contract counts the cluster's open jobs and listed as its search lists them, a cluster's
 * due date, suspension and priority null, those without retries alone with `failedOnly`; and the
 * model's jobs screen of each scope lists and counts what the view does (#841 M6,
 * job-lists.test-support.ts).
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { expect } from "vitest"
import { ENGINE_JOBS_DATA, ENGINE_OPEN_COCKPIT } from "../../tool-names.js"
import type { CockpitAppData, JobPanelData } from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"
import { CLUSTER_JOB_LISTS, holdJobsBeside, readJobsBeside } from "./job-lists.test-support.js"

/** The cockpit's jobs on the cluster, held to the contract's count and search over its wire. */
export async function jobsOfCluster(read: ClusterRead, runtime: ProcessRuntime): Promise<void> {
  const [app, all, withoutRetries, page] = await Promise.all([
    read<CockpitAppData>(ENGINE_OPEN_COCKPIT, { view: "jobs" }),
    runtime.countJobs({}),
    runtime.countJobs({ withoutRetries: true }),
    runtime.searchJobs({}, { limit: 50 }),
  ])
  expect(app.start?.view.section).toBe("jobs")
  const data = app.start?.data as JobPanelData
  expect(withoutRetries).toEqual({ count: 2 })
  expect(data).toMatchObject({
    totalCount: all.count,
    allCount: all.count,
    failedCount: withoutRetries.count,
    next: null,
  })
  const rows = data.jobs.map(({ id, processInstanceId, activityId, retries }) => [
    id,
    processInstanceId,
    activityId,
    retries,
  ])
  expect(rows).toEqual(
    page.items.map(({ id, instanceId, elementId, retriesLeft }) => [
      id,
      instanceId,
      elementId ?? null,
      retriesLeft,
    ]),
  )
  for (const job of data.jobs) {
    expect(job).toMatchObject({ dueDate: null, suspended: null, priority: null })
  }
  const failed = await read<JobPanelData>(ENGINE_JOBS_DATA, { failedOnly: true })
  expect(failed.jobs.map(({ retries }) => retries)).toEqual([0, 0])
  for (const asked of CLUSTER_JOB_LISTS) holdJobsBeside(await readJobsBeside(read, asked))
}
