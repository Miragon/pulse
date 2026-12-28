/**
 * What a key's counts count on an engine the server reads through the engine contract, a Camunda 8
 * cluster (`engine_activity_counts`, #767 B2), by the rules Camunda 7's counts follow
 * (counted-process.ts): with `tenantId` the key's process in that tenant, else its process in each
 * tenant the engine's processes name it in (read on the engine screen's floor,
 * `readEngineProcesses`, whose age the counts do not take: `tenantsFloor`), folded and listed in
 * `tenants`; with `version` that number in each tenant that has it, on the first one's diagram. Each
 * version's running counts say which versions run something, the only ones whose elements count
 * anything, and whether one runs an instance with an incident; summed, they are the key's numbers
 * now (`engine_process_stats`, #767 B4). A status of named processes names the key's tenants itself,
 * its rows' (`countedVersionsIn`, #941 call 2), so it reads no list of the whole cluster. The
 * versions are read with what each runs alone (`listVersionRuns`, #941), never with their open
 * incidents, which none of the three counts by, so a cluster searches no incident of a version for
 * them. PRIMARY: an unknown key, a tenant without it or a number the scope does not hold is refused,
 * never a view of zeros.
 */

import { BpmnProcessId, type ProcessRuntime, TenantId } from "@miragon/pulse-engine-core"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { listVersionRuns, type VersionRuns } from "../../lib/engine/version-runs.js"
import type { ActivityCountsArgs } from "../activity-counts-data.js"
import { unknownProcessError } from "../cockpit-process.js"
import {
  byTenant,
  countedVersions,
  countScopeOf,
  numberedVersions,
  type TenantsCounted,
  tenantsCounted,
} from "../counted-process.js"
import type { DefinitionVersion } from "../definition-info.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import { screenFloor } from "../screens/screen-floor.js"

/** The versions counted and their diagram, with what they run. */
export interface CountedVersions {
  readonly diagram: DefinitionVersion
  readonly versions: readonly DefinitionVersion[]
  /** The ids of the versions counted that run an instance. */
  readonly held: readonly string[]
  /** The ids of those that run an instance with an incident: only theirs are incidents searched. */
  readonly troubled: readonly string[]
  readonly tenants: TenantsCounted
  /** The versions counted with what each runs now, as the cluster's statistics count it. */
  readonly summaries: readonly VersionRuns[]
}

/** A version as the counted process's rules take it: no history's time to live on a cluster. */
const versionOf = ({ definition }: VersionRuns): DefinitionVersion => ({
  id: definition.id,
  key: definition.bpmnProcessId,
  name: definition.name ?? null,
  version: definition.version,
  historyTimeToLive: null,
  tenantId: definition.tenantId,
})

/**
 * The key's versions in each of `tenants` newest first, the processes of none before each tenant's
 * on a version number.
 */
async function versionsIn(
  runtime: ProcessRuntime,
  key: string,
  tenants: readonly (TenantId | null)[],
): Promise<VersionRuns[]> {
  const process = BpmnProcessId(key)
  const each = [...new Set(tenants)].sort(byTenant)
  const lists = await Promise.all(each.map((tenant) => listVersionRuns(runtime, process, tenant)))
  return lists.flat().sort((left, right) => right.definition.version - left.definition.version)
}

/**
 * The tenants the engine's processes name a key in, which go with that list and with a write on the
 * engine. They name what is counted and count nothing, so what counts there is no older for them
 * (`ageless`), or a cluster's most expensive counts would go with a list another view read before.
 */
const tenantsFloor = screenFloor<readonly (TenantId | null)[]>({ dropOnWrite: true, ageless: true })

/** The tenants the processes of `engine` name `key` in, read through the call's `runtime`. */
function tenantsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  key: string,
): Promise<readonly (TenantId | null)[]> {
  return tenantsFloor(engine, { key }, async () => {
    const { definitions } = await readEngineProcesses(engine, { runtime })
    return definitions.flatMap(({ latest }) =>
      latest.bpmnProcessId === key ? [latest.tenantId] : [],
    )
  })
}

/**
 * The key's versions newest first, the processes of none before each tenant's on a version number:
 * its process's in `tenantId` where named, else in every tenant the engine's processes name it in.
 */
async function versionsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  { processDefinitionKey: key, tenantId }: ActivityCountsArgs,
): Promise<VersionRuns[]> {
  if (tenantId !== undefined) {
    return [...(await listVersionRuns(runtime, BpmnProcessId(key), TenantId(tenantId)))]
  }
  return versionsIn(runtime, key, await tenantsOf(engine, runtime, key))
}

/** What the counts of `args` on `engine` count, read through the call's `runtime`. */
export async function countedVersionsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  args: ActivityCountsArgs,
): Promise<CountedVersions> {
  return countedOf(args, await versionsOf(engine, runtime, args))
}

/**
 * What the counts of the key count in each of `tenants`, its every version there, read through the
 * call's `runtime`: a status of named processes names the tenants of its rows.
 */
export async function countedVersionsIn(
  runtime: ProcessRuntime,
  key: string,
  tenants: readonly (TenantId | null)[],
): Promise<CountedVersions> {
  return countedOf({ processDefinitionKey: key }, await versionsIn(runtime, key, tenants))
}

/** What the counts of `args` count among the key's versions `summaries`, newest first. */
function countedOf(args: ActivityCountsArgs, summaries: readonly VersionRuns[]): CountedVersions {
  const key = args.processDefinitionKey
  if (args.tenantId !== undefined && summaries.length === 0) {
    throw unknownProcessError(key, args.tenantId)
  }
  const scope = countScopeOf(key, args.tenantId)
  const deployed = summaries.map(versionOf)
  const all = countedVersions(scope, deployed)
  const versions = args.version === undefined ? all : numberedVersions(scope, all, args.version)
  const ids = new Set(versions.map(({ id }) => id))
  const counted = summaries.filter(({ definition }) => ids.has(definition.id))
  const held = counted.filter(({ running }) => running > 0)
  return {
    diagram: versions[0],
    versions,
    held: held.map(({ definition }) => definition.id),
    troubled: held.flatMap(({ definition, withIncident }) =>
      withIncident > 0 ? [definition.id] : [],
    ),
    tenants: tenantsCounted(scope, deployed, versions),
    summaries: counted,
  }
}
