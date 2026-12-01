/**
 * What a key's numbers count (`engine_process_stats`, `engine_activity_counts`; owner decision
 * 2026-11-28, W2-5 of #689): with `tenantId`, a process's tenant as on every tool, the key's process
 * in that tenant alone, a key in one tenant as engine-core names a process: its versions there, its
 * runs narrowed at the engine by c7-core's `tenantQuery`, its statistics by the fold per process,
 * which on a key deployed in that tenant alone are its key's; a tenant of a known key that holds no
 * version of it is not found, never a view of zeros. Without it, the key over every tenant, as
 * `processDefinitionKey` spans on every tool, the answer naming the tenants it folds where a version
 * names one (`tenants`, null for the versions of none). The scope is known from the call alone, so
 * its reads go out at once beside the versions'.
 */

import { type DefinitionStatisticsRow, tenantQuery, type TenantQuery } from "@miragon/pulse-c7-core"
import { unknownProcessError } from "./cockpit-process.js"
import {
  type DefinitionVersion,
  foldStatsByKey,
  foldStatsByProcess,
  type KeyStats,
  unknownKeyError,
} from "./definition-info.js"

/** What an answer says of the tenants its numbers count: the one asked for, or those folded. */
export interface TenantsCounted {
  /** The tenant counted alone, where the call named one. */
  readonly tenantId?: string
  /** Without `tenantId`, the tenants folded where a version names one: null for those of none. */
  readonly tenants?: readonly (string | null)[]
}

/** A key's numbers' scope: the key, the tenant asked for, the filter of the runs counted. */
export interface CountScope {
  readonly key: string
  readonly tenantId: string | undefined
  /** The engine's filter of the runs counted; none where every run of the key counts. */
  readonly runs: TenantQuery | undefined
}

/** The scope of `key`'s numbers, `tenantId`'s process alone where named. */
export function countScopeOf(key: string, tenantId: string | undefined): CountScope {
  return { key, tenantId, runs: tenantId === undefined ? undefined : tenantQuery(tenantId) }
}

/**
 * The versions of the key the scope counts, newest first (as `versions` lists them): the tenant's,
 * else every one. PRIMARY: a key without a version fails as not found (`unknownKeyError`), and so
 * does a tenant that holds none of it.
 */
export function countedVersions(
  scope: CountScope,
  versions: readonly DefinitionVersion[],
): [DefinitionVersion, ...DefinitionVersion[]] {
  const { key, tenantId } = scope
  const own =
    tenantId === undefined ? versions : versions.filter((version) => version.tenantId === tenantId)
  const [latest, ...older] = own
  if (latest !== undefined) return [latest, ...older]
  throw versions.length === 0 || tenantId === undefined
    ? unknownKeyError(key)
    : unknownProcessError(key, tenantId)
}

/** Tenants in the order of their ids, the versions of none first (null). */
export function byTenant(left: string | null, right: string | null): number {
  if (left === right) return 0
  if (left === null || right === null) return left === null ? -1 : 1
  return left < right ? -1 : 1
}

/** The tenants of `versions`, the versions of none first (null), then by id. */
function tenantsOf(versions: readonly DefinitionVersion[]): (string | null)[] {
  return [...new Set(versions.map((version) => version.tenantId))].sort(byTenant)
}

/**
 * What the answer names of its tenants: the tenant asked for, else the tenants of the versions it
 * counts (`counted`, by default every one of the key) where a version of the key names a tenant;
 * nothing on a key of no tenant.
 */
export function tenantsCounted(
  scope: CountScope,
  versions: readonly DefinitionVersion[],
  counted: readonly DefinitionVersion[] = versions,
): TenantsCounted {
  if (scope.tenantId !== undefined) return { tenantId: scope.tenantId }
  return versions.some((version) => version.tenantId !== null)
    ? { tenants: tenantsOf(counted) }
    : {}
}

/**
 * The versions numbered `version` among those the scope counts (`countedVersions`): the tenant's
 * one where it names a tenant, else that number in every tenant that has it, the one of none first,
 * then by tenant, as the key's numbers fold every tenant. PRIMARY: a number the scope does not
 * hold is refused, naming the numbers it holds, in the tenant where named.
 */
export function numberedVersions(
  scope: CountScope,
  versions: readonly DefinitionVersion[],
  version: number,
): [DefinitionVersion, ...DefinitionVersion[]] {
  const [first, ...more] = versions
    .filter((candidate) => candidate.version === version)
    .sort((left, right) => byTenant(left.tenantId, right.tenantId))
  if (first !== undefined) return [first, ...more]
  const numbers = [...new Set(versions.map((candidate) => candidate.version))].join(", ")
  const where =
    scope.tenantId === undefined
      ? `on this engine (its versions: ${numbers})`
      : `in tenant "${scope.tenantId}" on this engine (its versions there: ${numbers})`
  throw new Error(
    `Version ${version} of process definition key "${scope.key}" is not deployed ${where}.`,
  )
}

/** The statistics of what the scope counts: its process's, else its key's over every tenant. */
export function countedStats(
  rows: readonly DefinitionStatisticsRow[],
  scope: CountScope,
): KeyStats | undefined {
  if (scope.tenantId === undefined) return foldStatsByKey(rows).get(scope.key)
  return foldStatsByProcess(rows).find(
    (stats) => stats.key === scope.key && stats.tenantId === scope.tenantId,
  )
}
