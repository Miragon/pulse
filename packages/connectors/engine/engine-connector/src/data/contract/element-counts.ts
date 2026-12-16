/**
 * The element counts of a process's versions on an engine the server reads through the engine
 * contract, a Camunda 8 cluster (`engine_activity_counts` on a cluster, #767 B2): the counts the web
 * app's process screen draws for one version, summed per element over the versions asked (D2).
 * Each version's element statistics are the contract's (`getElementStatistics`, c8-core's, which
 * splits a container's incidents by one incident search per container with incidents into those
 * raised there and, at a call activity, those in the instances it called, and leaves a container
 * `undivided` where that search stops counting). The caller asks for the versions that run
 * something (their running counts of `listVersionRuns`), so every other version, which counts
 * nothing, costs no read. A few versions are read at once, every one anew with the answer that
 * chose them and kept only within it (the answer's floor, `contract/activity-counts.ts`), so no
 * version's counts sum with counts read at another time: an instance migrated between two
 * versions counts once. Every version's read is primary: one left out would undercount the process.
 * Each version's own statistics stay beside the sum: the elements a version shows an incident at
 * are the ones whose jobs without retries are counted (element-failed-jobs.ts, #841 J6).
 */

import type { DiagramBadge } from "@miragon/pulse-board/builder"
import { mapLimit } from "@miragon/pulse-c7-core"
import {
  DefinitionId,
  type ElementStatistics,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"

/**
 * Versions read at once: each sends its statistics and, where an element holds an incident, its
 * diagram and one incident search per container that holds one.
 */
const VERSION_READS_AT_ONCE = 4

/** The incidents of a row: an undivided one holds every incident at it in `incidents`. */
const heldBy = (statistic: ElementStatistics): number =>
  statistic.incidents + statistic.incidentsInCalledInstances

/** The root incidents known to be raised at a row: an undivided one's known lower bound. */
const ownOf = (badge: DiagramBadge): number =>
  badge.undivided === undefined ? badge.incidents : (badge.ownIncidentsAtLeast ?? 0)

/**
 * Two versions' counts of one element as one: the sums, or, where either left the element
 * undivided, every incident it holds as one sum of unknown parts with the root incidents known to
 * be its own, as the badges roll an undivided container up (the board's `DiagramBadges`).
 */
function summed(left: DiagramBadge, right: DiagramBadge): DiagramBadge {
  const active = left.active + right.active
  if (left.undivided === undefined && right.undivided === undefined) {
    return {
      elementId: left.elementId,
      active,
      incidents: left.incidents + right.incidents,
      incidentsInCalledInstances:
        left.incidentsInCalledInstances + right.incidentsInCalledInstances,
    }
  }
  const own = ownOf(left) + ownOf(right)
  return {
    elementId: left.elementId,
    active,
    incidents: heldBy(left) + heldBy(right),
    incidentsInCalledInstances: 0,
    undivided: true,
    ...(own > 0 ? { ownIncidentsAtLeast: own } : {}),
  }
}

/** A version's element statistics, as the contract reads them. */
export interface VersionStatistics {
  readonly id: string
  readonly statistics: readonly ElementStatistics[]
}

/**
 * The statistics of each version `versionIds` names, read through `runtime` (the call's, so a
 * diagram is read once a call).
 */
export function readVersionStatistics(
  runtime: ProcessRuntime,
  versionIds: readonly string[],
): Promise<VersionStatistics[]> {
  return mapLimit([...new Set(versionIds)], VERSION_READS_AT_ONCE, async (id) => ({
    id,
    statistics: await runtime.getElementStatistics(DefinitionId(id)),
  }))
}

/** The statistics of `versions`, summed per element. */
export function summedPerElement(
  versions: readonly VersionStatistics[],
): Map<string, DiagramBadge> {
  const byElement = new Map<string, DiagramBadge>()
  for (const statistic of versions.flatMap(({ statistics }) => statistics)) {
    const known = byElement.get(statistic.elementId)
    byElement.set(statistic.elementId, known === undefined ? statistic : summed(known, statistic))
  }
  return byElement
}
