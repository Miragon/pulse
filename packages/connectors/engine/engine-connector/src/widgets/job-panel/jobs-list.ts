import type { Count } from "@miragon/pulse-ui"
import type { JobPanelData, ListTenant } from "../../view-models.js"

/** The route's scope: loadMore() pages its engine and filters, never the default engine. */
export interface JobsRoute {
  engine: string
  processDefinitionKey?: string
  /** The tenant a process opened its jobs in (null: none); absent, every tenant's. */
  onlyTenant?: ListTenant
  failedOnly?: boolean
}

/** The scope's flag goes out only when it narrows: every job is the feed's default. */
export function jobsFeedArgs({ engine, processDefinitionKey, onlyTenant, failedOnly }: JobsRoute) {
  const args: Record<string, unknown> = { engine }
  if (failedOnly) args.failedOnly = true
  if (processDefinitionKey) args.processDefinitionKey = processDefinitionKey
  if (processDefinitionKey && onlyTenant !== undefined) args.onlyTenant = onlyTenant
  return args
}

/** A count of the page on screen: a lower bound (`≥ n`) where a Camunda 8 cluster stopped counting. */
function jobCount(count: number, atLeast: true | undefined): Count {
  return atLeast === true ? { atLeast: count } : count
}

/** Every job of the process scope, whichever scope is listed: the All segment's count. */
export const allJobs = (data: JobPanelData): Count => jobCount(data.allCount, data.allCountAtLeast)

/** The jobs without retries of the process scope, whichever scope is listed. */
export const jobsWithoutRetries = (data: JobPanelData): Count =>
  jobCount(data.failedCount, data.failedCountAtLeast)
