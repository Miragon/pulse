/**
 * A Camunda 7 engine's newest open root incidents for the cause list (#671, slice S5; the design's
 * 3.2): c8-core's walk of the contract's incident search (`walkClusterIncidents`, which walks any
 * runtime of the contract) over the engine's runtime, as deep as I1 (b) sets, 2,000 incidents in
 * pages of 500, c7-core's page, on a floor of its own (`floor`) keyed on the whole filter the walk
 * pushes down (a process, a tenant, an element, a type, a time they were raised before): 30 s per
 * caller, at most 2 walks per caller and engine and 16 callers per engine, each caller's apart, and
 * gone for every caller after a write on the engine. A walk keeps when it began.
 *
 * Each incident is kept compact: its ids (its job's too), its version, its element, its type, its
 * retries left, its time and its message cut at 300 characters, the length the list shows of it,
 * with its root cause line (engine-core's `RootCauses`, the last `Caused by:` line) after the cut
 * where the cut would lose it, so a walk holds about 0.6 KB an incident (at most about 1 KB with a
 * root cause line), 2.4 MB per caller and 40 MB per engine as a rule. A cut that would change
 * the message's signature (a quoted text or an id it would split within the signature's reach)
 * keeps the message whole, so an incident's cause is the one its whole message names, and its
 * cause's head names the root cause its whole message names.
 *
 * Within the floor's 30 s a search, a message's signature and a cause's rows read nothing anew. A
 * later page of a cause's incidents reads the walk of its first page (`keptWalkFor`) where that
 * walk read every incident of its filter or holds the whole page; the cause list decides that over
 * the page it builds (`cause-list-data.ts`), else the page walks anew, raised before its cursor.
 */

import {
  type Incident,
  IncidentCauses,
  type IncidentFilter,
  RootCauses,
} from "@miragon/pulse-engine-core"
import type { IncidentScan } from "@miragon/pulse-screens/builder"
import { walkClusterIncidents } from "../../lib/engine/cluster-judgement.js"
import { type Camunda7, floor, type FloorReading } from "../../lib/engine/floor.js"

/** How deep a Camunda 7 engine's walk reads (I1 (b)): the depth its chat and verdict read. */
export const CAMUNDA_7_WALK = { limit: 2_000, page: 500 } as const

/** The characters of a message a kept incident holds, the length the cause list shows. */
const KEPT_MESSAGE = 300

/** How engine-core's `RootCauses` knows a message's root cause line. */
const CAUSED_BY = "Caused by: "

/** A walk of the newest open root incidents and when it began. */
export interface TimedWalk {
  readonly scan: IncidentScan
  readonly asOf: Date
}

/**
 * `message` as a kept incident holds it: cut at KEPT_MESSAGE, its root cause line after the cut
 * where the cut loses it (as `RootCauses` names it, at most 300 characters), whole where the cut
 * moves its cause.
 */
export function keptMessage(message: string): string {
  if (message.length <= KEPT_MESSAGE) return message
  const cut = message.slice(0, KEPT_MESSAGE)
  const root = RootCauses.lineOf(message) === undefined ? undefined : RootCauses.of(message)
  const kept =
    root === undefined || RootCauses.of(cut) === root ? cut : `${cut}\n${CAUSED_BY}${root}`
  return IncidentCauses.signature(kept) === IncidentCauses.signature(message) ? kept : message
}

/** `incident` as the floor keeps it: what the cause list reads of it, its message cut. */
export function keptIncident(incident: Incident): Incident {
  const { id, instanceId, definition, elementId, type, message, createdAt } = incident
  const { retriesLeft, job } = incident
  return {
    id,
    instanceId,
    definition,
    elementId,
    type,
    message: keptMessage(message),
    createdAt,
    ...(retriesLeft === undefined ? {} : { retriesLeft }),
    ...(job === undefined
      ? {}
      : { job: { id: job.id, ...(job.type === undefined ? {} : { type: job.type }) } }),
  }
}

/**
 * The newest open root incidents of a Camunda 7 engine by a filter, as deep as CAMUNDA_7_WALK, each
 * kept compact: one walk in the floor's 30 s per caller.
 */
export const walkCamunda7 = floor(
  async (
    { runtime, sentAt }: FloorReading<Camunda7>,
    filter: IncidentFilter,
  ): Promise<TimedWalk> => {
    const { items, truncated } = await walkClusterIncidents(runtime, filter, CAMUNDA_7_WALK)
    return {
      scan: { items: items.map((incident) => keptIncident(incident)), truncated },
      asOf: sentAt,
    }
  },
  { holds: { answers: 2, callers: 16 } },
)

/** The walk this caller keeps of a filter on an engine (a cause's first page), where one is kept. */
export const keptWalkFor = walkCamunda7.peek
