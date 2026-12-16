/**
 * The model's job list narrowed to an element and to an instance (#941; D2), beside what else shows
 * the same jobs: the reads the recording scripts make beside the status surfaces, of a cluster
 * (c8-cockpit-reads.test-support.ts into `C8_STATUS_ENGINE`) and of Camunda 7's status world
 * (status-screens.test-support.ts into `C7_STATUS_SCREENS`), so each recording keeps the answers
 * the numbers test makes over them (data/screens/job-list-data.scopes.numbers.test.ts). For each
 * process asked (a key in its tenant): its open jobs and those without retries
 * (`engine_get_screen` `jobs`), `engine_activity_counts` of the same process, each element's jobs
 * without retries, an element being one the list names or one the counts give a job without
 * retries, and each listed instance's open jobs. Each list reads whole there (one page, no part,
 * no lower bound); an element's list holds the process's jobs without retries at it, in the
 * process's order, and counts what `engine_activity_counts` counts there (on Camunda 7 a
 * multi-instance body's on the activity it repeats on both); an instance's list holds the
 * process's jobs of it, in the process's order, its jobs without retries those of them without
 * retries left.
 */

import type { JobListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ScreenFormData } from "../../data/json-forms.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_GET_SCREEN } from "../../tool-names.js"
import { JOB_LIST_FORM } from "../../tools/test-support/screen-forms.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** A process whose jobs the lists narrow: its key, and its tenant, none for a process without one. */
export interface JobScopesAsked {
  readonly processDefinitionKey: string
  readonly tenantId?: string
}

/** One process's lists and counts, as `readJobScopes` read them. */
export interface JobScopesRead {
  readonly asked: JobScopesAsked
  readonly process: JobListData
  readonly failed: JobListData
  readonly counts: ActivityCountsData
  /** Each element's jobs without retries. */
  readonly elements: readonly { readonly element: string; readonly list: JobListData }[]
  /** Each listed instance's open jobs. */
  readonly instances: readonly { readonly instance: string; readonly list: JobListData }[]
}

/** The jobs of a cluster seeded with the kit's world: pulse-order's charge holds one. */
export const CLUSTER_JOB_SCOPES: readonly JobScopesAsked[] = [
  { processDefinitionKey: "pulse-order" },
  { processDefinitionKey: "pulse-label" },
]

/** The model's job list of `args`, read through `read`. */
async function jobsOf(read: ClusterRead, args: Record<string, unknown>): Promise<JobListData> {
  const form = await read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "jobs", ...args })
  return JOB_LIST_FORM.parse(form.data)
}

/** Each of `values` once, in the order they first come. */
const once = (values: readonly (string | undefined)[]): string[] => [
  ...new Set(values.filter((value) => value !== undefined)),
]

/** The lists and counts of `asked`, read through `read` one after the other. */
async function readOne(read: ClusterRead, asked: JobScopesAsked): Promise<JobScopesRead> {
  const process = await jobsOf(read, { ...asked })
  const failed = await jobsOf(read, { ...asked, failedOnly: true })
  const counts = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { ...asked })
  const counted = counts.activities.filter(({ failedJobs }) => (failedJobs ?? 0) > 0)
  const elements = []
  for (const element of once([
    ...failed.rows.map(({ elementId }) => elementId),
    ...counted.map(({ activityId }) => activityId),
  ])) {
    elements.push({
      element,
      list: await jobsOf(read, { ...asked, activityId: element, failedOnly: true }),
    })
  }
  const instances = []
  for (const instance of once(process.rows.map(({ instanceId }) => instanceId))) {
    instances.push({ instance, list: await jobsOf(read, { processInstanceId: instance }) })
  }
  return { asked, process, failed, counts, elements, instances }
}

/** The lists and counts of each process `asked`, read through `read` one after the other. */
export async function readJobScopes(
  read: ClusterRead,
  asked: readonly JobScopesAsked[],
): Promise<JobScopesRead[]> {
  const scopes = []
  for (const one of asked) scopes.push(await readOne(read, one))
  return scopes
}

/** A list read whole: one page, no part, each count of its segment its rows, no lower bound. */
function holdWhole(list: JobListData, what: string): void {
  // toEqual: a flag the list leaves out is one that does not hold.
  expect({ next: list.next, part: list.part, atLeast: list.counts.atLeast }, what).toEqual({
    next: null,
    part: undefined,
    atLeast: undefined,
  })
  expect(list.counts[list.segment], what).toBe(list.rows.length)
}

const ids = (list: JobListData) => list.rows.map(({ id }) => id)

/** Each list of `read`, held to the process's lists and to its counts per element. */
export function holdJobScopes(read: JobScopesRead): void {
  const { asked, process, failed, counts } = read
  const tenantId = asked.tenantId ?? null
  const processScope = { bpmnProcessId: asked.processDefinitionKey, tenantId }
  for (const [what, list] of [
    ["process", process],
    ["failed", failed],
  ] as const) {
    holdWhole(list, what)
    expect(list.scope, what).toStrictEqual(processScope)
  }
  for (const { element, list } of read.elements) {
    const what = `${asked.processDefinitionKey} at ${element}`
    holdWhole(list, what)
    expect(list.scope, what).toStrictEqual({ ...processScope, elementId: element })
    expect(ids(list), what).toEqual(
      failed.rows.filter(({ elementId }) => elementId === element).map(({ id }) => id),
    )
    const row = counts.activities.find(({ activityId }) => activityId === element)
    expect([list.counts.withoutRetries, row?.failedJobsAtLeast], what).toEqual([
      row?.failedJobs ?? 0,
      undefined,
    ])
  }
  for (const { instance, list } of read.instances) {
    const what = `instance ${instance}`
    holdWhole(list, what)
    expect(list.scope, what).toStrictEqual({ instanceId: instance })
    const of = process.rows.filter(({ instanceId }) => instanceId === instance)
    expect(ids(list), what).toEqual(of.map(({ id }) => id))
    expect(list.counts.withoutRetries, what).toBe(
      of.filter(({ retriesLeft }) => retriesLeft === 0).length,
    )
  }
}
