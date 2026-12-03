/**
 * What a key's counts count on an engine the server reads through the engine contract, a Camunda 8
 * cluster (`engine_activity_counts`, #767 B2), by the rules Camunda 7's counts follow
 * (counted-process.ts): with `tenantId` the key's process in that tenant (`listVersions`), else its
 * process in each tenant the engine's processes name it in (read on the engine screen's floor,
 * `readEngineProcesses`), folded and listed in `tenants`; with `version` that number in each tenant
 * that has it, on the first one's diagram. Each version's running counts say which versions run
 * something, the only ones whose elements count anything, and whether one runs an instance with
 * an incident; summed, they are the key's numbers now (`engine_process_stats`, #767 B4). PRIMARY:
 * an unknown key, a tenant without it or a number the scope does not hold is refused, never a view
 * of zeros.
 */

import {
  BpmnProcessId,
  type ProcessRuntime,
  TenantId,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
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
  readonly summaries: readonly VersionSummary[]
}

/** A version as the counted process's rules take it: no history's time to live on a cluster. */
const versionOf = ({ definition }: VersionSummary): DefinitionVersion => ({
  id: definition.id,
  key: definition.bpmnProcessId,
  name: definition.name ?? null,
  version: definition.version,
  historyTimeToLive: null,
  tenantId: definition.tenantId,
})

/**
 * The key's versions newest first, the processes of none before each tenant's on a version number:
 * its process's in `tenantId` where named, else in every tenant the engine's processes name it in.
 */
async function versionsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  { processDefinitionKey: key, tenantId }: ActivityCountsArgs,
): Promise<VersionSummary[]> {
  const process = BpmnProcessId(key)
  if (tenantId !== undefined) return [...(await runtime.listVersions(process, TenantId(tenantId)))]
  const { definitions } = await readEngineProcesses(engine, { runtime })
  const tenants = [
    ...new Set(
      definitions.flatMap(({ latest }) => (latest.bpmnProcessId === key ? [latest.tenantId] : [])),
    ),
  ].sort(byTenant)
  const lists = await Promise.all(tenants.map((tenant) => runtime.listVersions(process, tenant)))
  return lists.flat().sort((left, right) => right.definition.version - left.definition.version)
}

/** What the counts of `args` on `engine` count, read through the call's `runtime`. */
export async function countedVersionsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  args: ActivityCountsArgs,
): Promise<CountedVersions> {
  const key = args.processDefinitionKey
  const summaries = await versionsOf(engine, runtime, args)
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
