import type { Client } from "@miragon/pulse-c7-client"
import { mapLimit } from "@miragon/pulse-c7-core"
import type { ElementStatisticsWithFailedJobs } from "@miragon/pulse-c7-core/runtime"
import { DefinitionId } from "@miragon/pulse-engine-core"
import { type Camunda7, floor, type FloorReading } from "../lib/engine/floor.js"
import { foldStatsByKey } from "./definition-info.js"
import { peekStatistics, readStatistics, type StatisticsRead } from "./statistics-floor.js"

/**
 * Versions read at once: a key with many versions never fans out in one burst. Each version's read
 * sends its statistics, then where an element holds an incident its diagram (through the one XML
 * cache, so once per caller) and the pages of its call activities' incidents, one after the other,
 * so this many versions' requests are in flight, the call activities' up to 8 each.
 */
const VERSION_READS_AT_ONCE = 4

/**
 * Versions a call reads each of while the caller's statistics floor is cold: two rounds of reads
 * at once. Up to it, the engine-wide statistics read, the costliest runtime read on a large
 * engine, would cost more than the reads of idle versions it spares, so a call reads every version
 * asked, an idle one answering all zero; past it, the call sends that read (`readStatistics`), and
 * it answers the caller's other views for 30 s. The same numbers either way.
 */
const COLD_FLOOR_VERSIONS = 2 * VERSION_READS_AT_ONCE

/**
 * When the versions were chosen while the caller's statistics floor is cold: every version asked,
 * one choice per engine and caller for 30 s or until a write, as the statistics read is one on a
 * warm floor. The counts it chose are kept under it (`versionFloor`) and hold their own age, so it
 * gives them none (`ageless`).
 */
const coldFloors = floor(
  ({ sentAt }: FloorReading<Camunda7>) => Promise.resolve({ chosenAt: sentAt.getTime() }),
  { ageless: true },
)

/** A version's element counts and when their read was sent (epoch milliseconds). */
interface VersionCounts {
  readonly elements: readonly ElementStatisticsWithFailedJobs[]
  readonly readAt: number
}

/**
 * The floor under a version's element counts: they read the statistics with every incident and the
 * incidents at the version's call activities whole, which loads the engine's database as the shared
 * process screen's read does (plan 3.2), so a caller's read of the same version while what chose it
 * answers (30 s at most) gets the counts read before, whichever view asked ("Running", the process
 * route or `engine_activity_counts`), and a Refresh within it reads nothing again.
 *
 * Each is kept under when it was chosen (`chosenAt`: the statistics read, or the cold floor). The
 * next choice reads every version anew, so counts one choice picked never sum with another's: an
 * instance migrated between two versions counts once. A caller keeps every version it read, so a
 * read of a key never evicts its own versions, however many it holds, and one caller's never
 * another's; as it keeps an answer the floor lets go those past their 30 s, so it holds what 16
 * callers read in about the minute before, the statistics' choice only the versions it names held or
 * does not list, the cold floor's at most COLD_FLOOR_VERSIONS a call.
 */
const versionFloor = floor(
  async (
    { runtime, sentAt }: FloorReading<Camunda7>,
    { id }: { readonly id: string; readonly chosenAt: number },
  ): Promise<VersionCounts> => ({
    elements: await runtime.getElementStatisticsWithFailedJobs(DefinitionId(id)),
    readAt: sentAt.getTime(),
  }),
  { holds: { answers: Infinity, callers: 16 } },
)

/** What one element of a key holds now, summed over the versions read. */
export interface ElementCounts {
  /** Tokens at the element, without those a root incident raised there holds. */
  active: number
  /** Open root incidents raised at the element. */
  incidents: number
  /** Open incidents of the instances the element called: copies, never part of the incident count. */
  incidentsInCalledInstances: number
  /** Jobs at the element whose retries are used up. */
  failedJobs: number
}

/** The element counts of some versions, and which of them hold each element's tokens. */
export interface ElementCountsRead {
  /** What each element holds, summed over the versions read. */
  readonly counts: Map<string, ElementCounts>
  /**
   * Per element, the versions read whose statistics count a token there, a root incident's among
   * them: a reader that judges an element by one version's diagram knows whether another
   * version's tokens lie there too, which that diagram cannot tell (a redeploy may give an id
   * another type).
   */
  readonly holders: ReadonlyMap<string, readonly string[]>
  /**
   * When the oldest read they stand on was sent (epoch milliseconds): a version's, or the
   * statistics read that chose the versions; never (`Infinity`) where no version was asked.
   */
  readonly readAt: number
}

/** The versions a call reads, and when they were chosen: their counts are kept under it. */
interface ChosenVersions {
  readonly ids: readonly string[]
  readonly chosenAt: number
  /** When the statistics read that chose them was sent; never (`Infinity`) on a cold floor. */
  readonly readAt: number
}

/**
 * The versions of `asked` whose element statistics can count anything: those the engine-wide
 * statistics name held (`KeyStats.heldVersionIds`: running instances, jobs without retries or open
 * root incidents), and those it does not list (deployed since), which it cannot say hold nothing. A
 * version's tokens and the copies its call activities hold live on its running instances (a copy on
 * the instance that waits at the call), its jobs without retries and root incidents the statistics
 * count themselves, so every other version's element statistics are all zero: it counts nothing and
 * costs no read.
 */
function heldIn(statistics: StatisticsRead, asked: readonly string[]): string[] {
  const stats = [...foldStatsByKey(statistics.rows).values()]
  const listed = new Set(stats.flatMap(({ versionIds }) => versionIds))
  const held = new Set(stats.flatMap(({ heldVersionIds }) => heldVersionIds))
  return asked.filter((id) => held.has(id) || !listed.has(id))
}

/**
 * The versions of `asked` a call reads: the held ones by this caller's statistics read of the last
 * 30 s where one answered (`peekStatistics`), else, past COLD_FLOOR_VERSIONS, by one sent now
 * (primary, as every version's read is: one left out would undercount the key), else every one,
 * under the caller's cold floor.
 */
async function versionsToRead(client: Client, asked: readonly string[]): Promise<ChosenVersions> {
  const statistics =
    peekStatistics(client) ??
    (asked.length > COLD_FLOOR_VERSIONS ? await readStatistics(client) : undefined)
  if (statistics !== undefined) {
    const { readAt } = statistics
    return { ids: heldIn(statistics, asked), chosenAt: readAt, readAt }
  }
  return { ids: asked, ...(await coldFloors({ client })), readAt: Infinity }
}

/**
 * The counts on the diagrams of `versionIds`, summed per element, by the rule the shared process
 * screen reads them with: each version's element statistics (c7-core's `ElementStatisticsReader`
 * over the server's wire, with each element's jobs without retries and every incident at an
 * element from the same one statistics read, a multi-instance body's counts on the activity it
 * repeats), whose incidents are root incidents wherever no copy can lie, and which reads the
 * incidents at the version's call activities whole to tell the root incidents raised there from
 * the copies a call activity holds of its called instances' (`isRootIncident`), the named exception
 * to "never a scan" (invariant 7), since the read is whole and never a capped page. Only versions
 * that can count something are read where the caller's statistics say which, a few asked on a cold
 * floor each (`versionsToRead`), at most {@link VERSION_READS_AT_ONCE} at once, each kept while
 * what chose it answers (`versionFloor`). Every version's read is primary, and so is a statistics
 * read sent to choose them: one left out would undercount the key.
 */
export async function readElementCounts(
  client: Client,
  versionIds: readonly string[],
): Promise<Map<string, ElementCounts>> {
  return (await readElementCountsWithHolders(client, versionIds)).counts
}

/**
 * The counts of `readElementCounts`, from the same reads, with the versions that hold each
 * element's tokens (`holders`), which the open user tasks' rule asks (activity-open-tasks.ts), and
 * how old those reads are (`readAt`), which an answer built on them names and ages from.
 */
export async function readElementCountsWithHolders(
  client: Client,
  versionIds: readonly string[],
): Promise<ElementCountsRead> {
  const counts = new Map<string, ElementCounts>()
  const holders = new Map<string, string[]>()
  const asked = [...new Set(versionIds)]
  if (asked.length === 0) return { counts, holders, readAt: Infinity }
  const { ids, chosenAt, readAt: statisticsAt } = await versionsToRead(client, asked)
  const perVersion = await mapLimit(ids, VERSION_READS_AT_ONCE, async (id) => ({
    id,
    ...(await versionFloor({ client }, { id, chosenAt })),
  }))
  for (const { id: versionId, elements } of perVersion) {
    for (const element of elements) {
      const id = element.elementId
      const known = counts.get(id) ?? {
        active: 0,
        incidents: 0,
        incidentsInCalledInstances: 0,
        failedJobs: 0,
      }
      known.active += element.active
      known.incidents += element.incidents
      known.incidentsInCalledInstances += element.incidentsInCalledInstances
      known.failedJobs += element.failedJobs
      counts.set(id, known)
      if (element.active + element.incidents > 0) {
        holders.set(id, [...(holders.get(id) ?? []), versionId])
      }
    }
  }
  const readAt = Math.min(statisticsAt, ...perVersion.map((version) => version.readAt))
  return { counts, holders, readAt }
}
