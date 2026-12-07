/**
 * The cockpit's jobs view beside the model's jobs screen of the same jobs (#841, slice M6; D2): the
 * reads the recording scripts make beside the status surfaces, of a cluster
 * (c8-cockpit-reads.test-support.ts into `C8_STATUS_ENGINE`) and of Camunda 7's status world
 * (status-screens.test-support.ts into `C7_STATUS_SCREENS`), so each recording keeps the answers
 * both need, and that the numbers test makes over those answers
 * (data/screens/job-list-data.numbers.test.ts): each scope's view (`engine_jobs_data`) and the
 * model's form of it (`engine_get_screen` `jobs`), read at once, and the Camunda 8 engine suite
 * makes on a live cluster (c8-jobs.test-support.ts). A process's view is narrowed to the tenant the
 * form names (`onlyTenant`, null for none), so both read one scope: the view of a key alone spans
 * its every tenant, where the form reads the tenant its key names (job-list-data.apart.test.ts,
 * which also holds what else a Camunda 7 view of a process holds: its jobs outside any instance, a
 * timer start event's and a signal start event's asynchronous one, which the form leaves out, and
 * an exact count past 5,000 message jobs, where the form names a lower bound; no process the
 * recordings read holds either). The view holds the form's counts, a lower bound where the form
 * names one, its rows in their order, each the same job of the same instance with the same retries,
 * and on a cluster its cursor: Camunda 7's view pages by offset and names none, so a list held here
 * fits one page there (`holdJobsBeside`).
 */

import type { JobListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import { ENGINE_GET_SCREEN, ENGINE_JOBS_DATA } from "../../tool-names.js"
import { JOB_LIST_FORM } from "../../tools/test-support/screen-forms.js"
import type { JobPanelData } from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** A job list both open: the whole engine's or a process's in a tenant, or those without retries. */
export interface JobsAsked {
  readonly processDefinitionKey?: string
  /** The process's tenant, none for a process without one. */
  readonly tenantId?: string
  readonly failedOnly?: true
}

/** The cockpit's jobs view of a scope and the model's form of it. */
export interface JobsBeside {
  readonly view: JobPanelData
  readonly form: JobListData
}

/** The jobs of a cluster seeded with the kit's world that both read: pulse-order has no tenant. */
export const CLUSTER_JOB_LISTS: readonly JobsAsked[] = [
  {},
  { failedOnly: true },
  { processDefinitionKey: "pulse-order" },
  { processDefinitionKey: "pulse-order", failedOnly: true },
]

/** The view and the form of `asked`, read through `read` at once. */
export async function readJobsBeside(read: ClusterRead, asked: JobsAsked): Promise<JobsBeside> {
  const { processDefinitionKey, tenantId, failedOnly } = asked
  const segment = failedOnly === true ? { failedOnly } : {}
  const viewScope =
    processDefinitionKey === undefined ? {} : { processDefinitionKey, onlyTenant: tenantId ?? null }
  const formScope = { processDefinitionKey, tenantId }
  const [view, form] = await Promise.all([
    read<JobPanelData>(ENGINE_JOBS_DATA, { ...viewScope, ...segment }),
    read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "jobs", ...formScope, ...segment }),
  ])
  return { view, form: form.data as JobListData }
}

/** The view, held to the form of the same scope over the same answers. */
export function holdJobsBeside({ view, form }: JobsBeside): void {
  const data = JOB_LIST_FORM.parse(form)
  const stopped = new Set(data.counts.atLeast ?? [])
  const { totalCount, allCount, failedCount } = view
  const { totalCountAtLeast, allCountAtLeast, failedCountAtLeast } = view
  // toEqual: a flag the view leaves out is one the form does not name.
  expect({
    totalCount,
    allCount,
    failedCount,
    totalCountAtLeast,
    allCountAtLeast,
    failedCountAtLeast,
  }).toEqual({
    totalCount: data.counts[data.segment],
    allCount: data.counts.all,
    failedCount: data.counts.withoutRetries,
    totalCountAtLeast: stopped.has(data.segment) || undefined,
    allCountAtLeast: stopped.has("all") || undefined,
    failedCountAtLeast: stopped.has("withoutRetries") || undefined,
  })
  expect(view.filters.failedOnly === true).toBe(data.segment === "withoutRetries")
  expect(view.next ?? null).toBe(data.next)
  expect(
    view.jobs.map(({ id, processInstanceId, retries }) => [id, processInstanceId, retries]),
  ).toEqual(
    data.rows.map(({ id, instanceId, retriesLeft }) => [id, instanceId ?? null, retriesLeft]),
  )
}

/** Each of `lists` read as the recordings read them, one after the other. */
export async function readEachJobList(
  read: ClusterRead,
  lists: readonly JobsAsked[],
): Promise<void> {
  for (const asked of lists) await readJobsBeside(read, asked)
}
