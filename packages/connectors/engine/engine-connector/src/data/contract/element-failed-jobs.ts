/**
 * A Camunda 8 cluster's jobs without retries per element (`engine_activity_counts` and the
 * cockpit's process on it, #841 J6): one count of the contract's open jobs without retries
 * (`countJobs` with `withoutRetries`, J3) per scope counted and element whose statistics in a
 * version of that scope running something show an incident raised there (its own, or an
 * `undivided` container's together), summed per element over the scopes. A scope is the key's
 * process in a tenant where every version of it is counted (no `version` asked), the filter of the
 * process's own count (c8-core's `FailedJobs`, J5) with the element, so a process's elements and
 * its count sum alike, at a cost that does not grow with its versions; else each version counted.
 * Every other element counts 0 without a read, by the rule the process's count follows: a job
 * whose retries ran out raises a `*_NO_RETRIES` incident at its own element in its own instance and
 * holds it until the incident is resolved, so its element shows an open incident raised there in
 * the job's version, while a call activity's incidents in called instances are the called
 * process's, its jobs at the called process's elements; as exported, since jobs and incidents
 * export apart. A scope with such an element is counted once more for its jobs without retries
 * that name no element (decision 5: on 8.9 with Elasticsearch or OpenSearch the exporter clears a
 * failed job's element), and where it holds any, each element counted in it is a lower bound, as
 * is one whose count the cluster stopped (past 10,000). The counts are read eight at once, as the
 * process's are, through the call's runtime, and stand on the answer's floor (activity-counts.ts);
 * they are the tool's primary, as Camunda 7's statistics count them, so a failed count fails its
 * call, and an enrichment of the cockpit's process, each row's null there.
 */

import { mapLimit } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type ElementStatistics,
  type JobCount,
  type JobFilter,
  type ProcessRuntime,
  type TenantId,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import { countJobsWithoutElement } from "../../lib/engine/jobs-without-element.js"
import type { ActivityCountsArgs } from "../activity-counts-data.js"
import type { VersionStatistics } from "./element-counts.js"

/** Counts read at once, as the overview and the status read a process's (`FewAtOnce`). */
const COUNTS_AT_ONCE = 8

/** Where the jobs are counted: a process in its tenant, or a version, and its versions held. */
export interface JobScope {
  /** The jobs it holds: `{ bpmnProcessId, tenantId }` or `{ definitionId }`. */
  readonly filter: JobFilter
  /** The statistics of its versions that run something. */
  readonly versions: readonly VersionStatistics[]
}

/**
 * The scopes the jobs of `versions` are counted in: without a version asked, every version of the
 * key counted, the key's process in each tenant `summaries` name them in; else each version.
 */
export function jobScopesOf(
  args: ActivityCountsArgs,
  summaries: readonly VersionSummary[],
  versions: readonly VersionStatistics[],
): JobScope[] {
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

/** One count of a scope: of an element's jobs without retries, or of those that name none. */
interface Ask {
  readonly scope: JobScope
  readonly elementId?: string
}

/** Whether an element may hold a job without retries in a version: an incident raised there. */
const mayHold = (statistic: ElementStatistics): boolean => statistic.incidents > 0

/** A scope's counts: each element that may hold one in a version of it, then those naming none. */
function asksOf(scope: JobScope): Ask[] {
  const held = new Set(
    scope.versions.flatMap(({ statistics }) =>
      statistics.filter(mayHold).map(({ elementId }) => elementId),
    ),
  )
  if (held.size === 0) return []
  return [...[...held].map((elementId) => ({ scope, elementId })), { scope }]
}

/** Whether a count holds anything: a lower bound always may. */
const holdsAny = ({ count, atLeast }: JobCount): boolean => count > 0 || atLeast === true

/** Two counts as one, a lower bound where either is or `bound` says so. */
function plus(known: JobCount | undefined, counted: JobCount, bound: boolean): JobCount {
  const count = (known?.count ?? 0) + counted.count
  const atLeast = bound || known?.atLeast === true || counted.atLeast === true
  return atLeast ? { count, atLeast: true } : { count }
}

/** The count `ask` names, read through `runtime`. */
function countOf(runtime: ProcessRuntime, { scope, elementId }: Ask): Promise<JobCount> {
  const filter: JobFilter = { ...scope.filter, withoutRetries: true }
  if (elementId === undefined) return countJobsWithoutElement(runtime, filter)
  return runtime.countJobs({ ...filter, elementId: ElementId(elementId) })
}

/**
 * The jobs without retries at each element the versions of `scopes` show an incident at, summed
 * over the scopes, a lower bound where one is; an element absent holds none.
 */
export async function readElementFailedJobs(
  runtime: ProcessRuntime,
  scopes: readonly JobScope[],
): Promise<Map<string, JobCount>> {
  const read = await mapLimit(scopes.flatMap(asksOf), COUNTS_AT_ONCE, async (ask) => ({
    ask,
    counted: await countOf(runtime, ask),
  }))
  const lost = new Set(
    read.flatMap(({ ask, counted }) =>
      ask.elementId === undefined && holdsAny(counted) ? [ask.scope] : [],
    ),
  )
  const byElement = new Map<string, JobCount>()
  for (const { ask, counted } of read) {
    if (ask.elementId === undefined) continue
    const known = byElement.get(ask.elementId)
    byElement.set(ask.elementId, plus(known, counted, lost.has(ask.scope)))
  }
  return byElement
}
