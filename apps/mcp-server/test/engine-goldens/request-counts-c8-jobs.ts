import { TENANTS } from "./medium-c8-processes.js"

/** The model's jobs without retries of the whole cluster (#841 M6). */
const SCREEN_JOBS = { screen: "jobs", failedOnly: true }

/**
 * The calls of the cockpit's jobs (slice J4 of #841) the request-count golden of Camunda 8 counts
 * (request-counts-c8.golden.test.ts), each by its name in the golden: the whole cluster's first
 * page of every open job and of those without retries, a later page after the first page's cursor
 * on the same server, a process's in every tenant and shipping's in us alone, and the cockpit's
 * start on its jobs; and the model's jobs screen (#841 M6) with its feed, the whole cluster's
 * without retries, its later page, a process's in the tenant its key names and shipping's in us.
 * Each reads its page and the counts of both segments; the default cluster counts its open jobs and
 * those without retries past 10,000 (payment's outage), and so does the cluster of the settlement
 * run, whose open order lines hold 10,500 jobs.
 */
export const JOB_CALLS: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ["engine_jobs_data", {}],
  ["engine_jobs_data:failed", { failedOnly: true }],
  ["engine_jobs_data:later", {}],
  ["engine_jobs_data:process", { processDefinitionKey: "process-28" }],
  ["engine_jobs_data:run", { engine: "prod-3" }],
  [
    "engine_jobs_data:tenant",
    { engine: "prod-3", processDefinitionKey: "shipping", onlyTenant: TENANTS.us },
  ],
  ["engine_open_cockpit:jobs", { view: "jobs" }],
  ["engine_get_screen:jobs", SCREEN_JOBS],
  ["engine_get_screen:jobs-later", SCREEN_JOBS],
  ["engine_get_screen:jobs-process", { screen: "jobs", processDefinitionKey: "process-28" }],
  [
    "engine_get_screen:jobs-tenant",
    { screen: "jobs", engine: "prod-3", processDefinitionKey: "shipping", tenantId: TENANTS.us },
  ],
  ["engine_screen_jobs_data", { failedOnly: true }],
]

/** The later page of the jobs, counted after the first page whose cursor it continues. */
export const JOB_AFTER_FIRST: Readonly<Record<string, readonly [string, Record<string, unknown>]>> =
  {
    "engine_jobs_data:later": ["engine_jobs_data", {}],
    "engine_get_screen:jobs-later": ["engine_get_screen", SCREEN_JOBS],
  }
