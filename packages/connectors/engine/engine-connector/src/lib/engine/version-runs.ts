/**
 * A key's versions in a tenant with what each runs, newest first (#941, the follow-up "a lighter
 * version read"): its running instances and those with an incident, as the contract's
 * `listVersions` gives them, without the count of each version's open incidents, which the counts
 * per element (`engine_activity_counts`), a process's numbers (`engine_process_stats`) and the open
 * user tasks' guard of a status of named processes never read. On a cluster c8-core's read beyond
 * the contract (`C8Runtime.listVersionRuns`), which shares the versions search and the statistics
 * with `listVersions` in a call and sends no incident search; through any other runtime of the
 * contract its `listVersions`, whose versions hold their runs too. Of the engine module's shipped
 * code only src/lib/engine imports c8-core.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import type {
  BpmnProcessId,
  ProcessRuntime,
  TenantId,
  VersionSummary,
} from "@miragon/pulse-engine-core"

/** A version with what it runs: its running instances and those with an incident. */
export type VersionRuns = Pick<VersionSummary, "definition" | "running" | "withIncident">

/** The versions of `bpmnProcessId` in `tenantId` with what each runs, read through `runtime`. */
export function listVersionRuns(
  runtime: ProcessRuntime,
  bpmnProcessId: BpmnProcessId,
  tenantId: TenantId | null,
): Promise<readonly VersionRuns[]> {
  if (runtime instanceof C8Runtime) return runtime.listVersionRuns(bpmnProcessId, tenantId)
  return runtime.listVersions(bpmnProcessId, tenantId)
}
