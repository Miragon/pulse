/**
 * Where a Camunda 8 cluster's counts per element are read (`engine_activity_counts` and the
 * cockpit's process on it, #841 J6 and U3): without a version asked every version of the key is
 * counted, so each element is counted in the key's process of each tenant the versions name it in,
 * the filter of the process's own counts (J5's), at a cost that does not grow with its versions;
 * with a version asked, in each version counted. Its jobs without retries (element-failed-jobs.ts)
 * and its open user tasks (element-open-tasks.ts) are read in the same scopes, so an element's
 * figures sum alike, and each scope keeps the statistics of its versions that run something, which
 * name the elements read in it.
 */

import { BpmnProcessId, DefinitionId, type TenantId } from "@miragon/pulse-engine-core"
import type { VersionRuns } from "../../lib/engine/version-runs.js"
import type { ActivityCountsArgs } from "../activity-counts-data.js"
import type { VersionStatistics } from "./element-counts.js"

/** A scope's filter: a process in its tenant, or a version. */
type ScopeFilter =
  | { readonly bpmnProcessId: BpmnProcessId; readonly tenantId: TenantId | null }
  | { readonly definitionId: DefinitionId }

/** Where the counts are read: a process in its tenant, or a version, and its versions held. */
export interface ElementScope {
  readonly filter: ScopeFilter
  /** The statistics of its versions that run something. */
  readonly versions: readonly VersionStatistics[]
}

/**
 * The scopes the counts of `versions` are read in: without a version asked, every version of the
 * key counted, the key's process in each tenant `summaries` name them in; else each version.
 */
export function elementScopesOf(
  args: ActivityCountsArgs,
  summaries: readonly VersionRuns[],
  versions: readonly VersionStatistics[],
): ElementScope[] {
  if (args.version !== undefined) {
    return versions.map((version) => ({
      filter: { definitionId: DefinitionId(version.id) },
      versions: [version],
    }))
  }
  const tenantOf = new Map<string, TenantId | null>(
    summaries.map(({ definition }) => [definition.id, definition.tenantId]),
  )
  const byTenant = new Map<TenantId | null, VersionStatistics[]>()
  for (const version of versions) {
    const tenantId = tenantOf.get(version.id) ?? null
    byTenant.set(tenantId, [...(byTenant.get(tenantId) ?? []), version])
  }
  const bpmnProcessId = BpmnProcessId(args.processDefinitionKey)
  return [...byTenant].map(([tenantId, held]) => ({
    filter: { bpmnProcessId, tenantId },
    versions: held,
  }))
}
