/**
 * The engine contract's time windows as the engine reads them. A window of the contract
 * (`startedAfter`, `startedBefore`, `endedAfter`, `endedBefore` of `InstanceFilter`; `createdAfter`,
 * `createdBefore` of `IncidentFilter`) holds an instant from its after bound, inclusive, up to its
 * before bound, exclusive. The engine records its times to the millisecond and holds a query's two
 * bounds alike: the history's instance query both inclusive (`START_TIME_ >= startedAfter`,
 * `START_TIME_ <= startedBefore`, and so `finishedAfter` and `finishedBefore` over `END_TIME_`), the
 * runtime's incident query both exclusive (`INCIDENT_TIMESTAMP_ > incidentTimestampAfter`,
 * `INCIDENT_TIMESTAMP_ < incidentTimestampBefore`), in Operaton's and CIB seven's mappings alike.
 * So an inclusive query's before bound and an exclusive query's after bound go a millisecond early,
 * which holds the same instants of the millisecond the engine records, each in the engine's date
 * format in UTC. A bound that names no instant fails as a `RangeError` before anything is sent.
 * Pure.
 */

import type { IsoTimestamp, InstanceFilter } from "@miragon/pulse-engine-core"
import { engineFormat } from "../dates.js"

/** How an engine's query holds both its bounds. */
export type EngineBounds = "inclusive" | "exclusive"

/** A window's bounds in the engine's date format, each where the window has it. */
export interface EngineWindow {
  readonly after?: string
  readonly before?: string
}

/** How many milliseconds early each bound goes for a query that holds both its bounds so. */
const EARLY: Readonly<Record<EngineBounds, { readonly after: number; readonly before: number }>> = {
  inclusive: { after: 0, before: 1 },
  exclusive: { after: 1, before: 0 },
}

/** `bound` in the engine's date format, `early` milliseconds before it. */
function engineBound(bound: IsoTimestamp, early: number): string {
  const instant = Date.parse(bound)
  if (Number.isNaN(instant)) throw new RangeError(`"${bound}" names no instant to bound by`)
  return engineFormat(instant - early)
}

/**
 * The window from `after` (inclusive) up to `before` (exclusive) as a query reads it that holds
 * both its bounds as `bounds` says.
 */
export function engineWindowOf(
  after: IsoTimestamp | undefined,
  before: IsoTimestamp | undefined,
  bounds: EngineBounds,
): EngineWindow {
  const early = EARLY[bounds]
  return {
    ...(after === undefined ? {} : { after: engineBound(after, early.after) }),
    ...(before === undefined ? {} : { before: engineBound(before, early.before) }),
  }
}

/** Whether `filter` narrows its instances by when they started or ended. */
export function hasTimeWindow(filter: InstanceFilter): boolean {
  return [filter.startedAfter, filter.startedBefore, filter.endedAfter, filter.endedBefore].some(
    (bound) => bound !== undefined,
  )
}
