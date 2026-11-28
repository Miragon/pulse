/**
 * The processes of the overview's health (owner decision 2026-11-28, W2-5 of #689): a process is a
 * key in one tenant, as the overview's definitions table counts it since #741 and engine_status's
 * definitions and incident groups do, so the health counts its processes by c7-core's fold per
 * process and a cause names the processes its root incidents lie in, a key in two tenants as two.
 * A version's process comes from the same floored statistics read the counts come from: its key
 * and its tenant; a version the read does not list (deployed since) names the key its id carries
 * and the incident's own tenant, as c7-core's incident groups take it.
 */

import type { DefinitionStatisticsRow } from "@miragon/pulse-c7-core"
import type { ClusterProcess } from "../view-models.health.js"
import { type IncidentLike, UNKNOWN } from "./cluster-scan.js"
import { definitionKeyInId, foldStatsByProcess } from "./definition-info.js"

/** A process as a payload names it: its key, and its tenant only where it has one. */
function clusterProcess(key: string, tenantId: string | null | undefined): ClusterProcess {
  return tenantId ? { processDefinitionKey: key, tenantId } : { processDefinitionKey: key }
}

/** The identity of a process among others: its key and its tenant. */
export const processIdOf = (process: ClusterProcess): string =>
  JSON.stringify([process.processDefinitionKey, process.tenantId ?? null])

/** The process each incident lies in, by its version: `(unknown)` where no key is known. */
export function processResolver(
  rows: readonly DefinitionStatisticsRow[],
): (incident: IncidentLike) => ClusterProcess {
  const byId = new Map(rows.map(({ definition }) => [definition.id, definition]))
  return (incident) => {
    const id = incident.processDefinitionId ?? ""
    const version = byId.get(id)
    if (version !== undefined) return clusterProcess(version.key, version.tenantId)
    const key = id === "" ? null : definitionKeyInId(id)
    return key === null ? { processDefinitionKey: UNKNOWN } : clusterProcess(key, incident.tenantId)
  }
}

/** The processes' numbers, exact: the definition statistics' (`rootIncidents=true`) per process. */
export function processCounts(rows: readonly DefinitionStatisticsRow[]) {
  const processes = foldStatsByProcess(rows)
  return {
    totalIncidents: processes.reduce((sum, p) => sum + p.incidentCount, 0),
    affectedDefinitions: processes.filter((p) => p.incidentCount > 0).length,
    runningInstances: processes.reduce((sum, p) => sum + p.instances, 0),
    totalDefinitions: processes.length,
  }
}

/** The latest version's name of each process, by its identity (`processIdOf`). */
export function latestNames(rows: readonly DefinitionStatisticsRow[]): Map<string, string | null> {
  return new Map(
    foldStatsByProcess(rows).map((stats) => [
      processIdOf(clusterProcess(stats.key, stats.tenantId)),
      stats.latest.name,
    ]),
  )
}

/** A cause's root incidents per process, the first counted first among equals. */
export class ProcessTally {
  private readonly counts = new Map<string, { process: ClusterProcess; count: number }>()

  add(process: ClusterProcess): void {
    const id = processIdOf(process)
    const known = this.counts.get(id)
    if (known === undefined) this.counts.set(id, { process, count: 1 })
    else known.count += 1
  }

  /** Its processes, most-affected first. */
  processes(): ClusterProcess[] {
    return [...this.counts.values()]
      .sort((left, right) => right.count - left.count)
      .map(({ process }) => process)
  }

  /** Its keys, most-affected first: a key's count its processes' sum. */
  keys(): string[] {
    const byKey = new Map<string, number>()
    for (const { process, count } of this.counts.values()) {
      const key = process.processDefinitionKey
      byKey.set(key, (byKey.get(key) ?? 0) + count)
    }
    return [...byKey.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key)
  }
}

/**
 * A cause's processes as the overview's facts name them: only where one names a tenant, since its
 * keys say the rest on an engine without tenants.
 */
export function tenantedProcesses(processes: readonly ClusterProcess[] | undefined) {
  return processes?.some((process) => process.tenantId !== undefined) === true ? { processes } : {}
}
