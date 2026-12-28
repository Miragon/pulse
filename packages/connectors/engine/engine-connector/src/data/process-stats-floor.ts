/**
 * The floor under a process's numbers (`engine_process_stats`, F29, owner decision 2026-11-26): a
 * build reads up to a few hundred counts, so a call of the same range gets the answer built before
 * while that stands, and however long it waits its turn before. It keys on the process and range
 * the build reads (the key and the tenant the call names, none for every tenant), never the raw
 * arguments: the zone as the runtime spells it, an explicit `from` cut down and `to` cut up to a
 * whole minute (`wholeMinutes`), a `to` the cut brings to now or later as one left out, read up to
 * now as of the build. So arguments a few milliseconds apart share one build; the answer's `range`
 * is the one served and `range.cut` says where it differs from what the call asked, and a build up
 * to a now at or before the asked `from` is never served (`serves`). Builds go one at a time per
 * engine through a gate of their own (`createOwnerGate`), so distinct ranges queue instead of
 * loading the engine at once, while the single reads of `oneAtATime` (the Throughput statistics, a
 * build's ranks) wait for no whole build. The range, the last 24 hours and the `asOf` they bound
 * are fixed when the call comes, and a range the buckets refuse is refused then, before any wait in
 * the queue. Both dialects stand on it: Camunda 7 by process-stats-data.ts, a Camunda 8 cluster by
 * contract/process-stats.ts.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { engineDateMillis, toEngineDate } from "@miragon/pulse-c7-core"
import { type Camunda7, floor, type Reading } from "../lib/engine/floor.js"
import { createOwnerGate } from "../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { readContractProcessStats } from "./contract/process-stats.js"
import { type ProcessStatsData, readProcessStats } from "./process-stats-data.js"
import {
  type BucketRange,
  type BucketRequest,
  bucketsOf,
  canonicalTimeZone,
  dayStartOf,
  type StatsBucket,
  wholeMinutes,
} from "./stats-buckets.js"

export interface ProcessStatsArgs {
  processDefinitionKey: string
  /** A process's tenant: that process alone; without it the key in every tenant. */
  tenantId?: string
  /** ISO 8601, as the schema takes it. */
  from?: string
  to?: string
  bucket: StatsBucket
  /** IANA: the buckets' days and hours, and the day a bare `from` or `to` is (default UTC). */
  timeZone?: string
}

const DEFAULT_TIME_ZONE = "UTC"

/** An engine as a process's numbers are read: a Camunda 7 engine by its client, else a cluster. */
type StatsEngine = (Camunda7 & { readonly engineId: string }) | ResolvedContractEngine

/** What tells a build apart: a process over a range in whole minutes, no `to` where that is now. */
interface StatsCounted
  extends Pick<ProcessStatsArgs, "processDefinitionKey" | "tenantId">, BucketRequest {}

/** What a build reads, and what its call fixed as it came. */
interface StatsAsked {
  readonly counted: StatsCounted
  readonly call: {
    readonly nowMs: number
    readonly range: BucketRange
    /** The instant the call asked from, uncut. */
    readonly from: number | undefined
  }
}

function readStats(
  reading: Reading<StatsEngine>,
  { counted, call: { nowMs, range } }: StatsAsked,
): Promise<ProcessStatsData> {
  const { engine } = reading
  const { processDefinitionKey, tenantId, bucket, timeZone } = counted
  const query = { processDefinitionKey, tenantId, range, bucket, timeZone }
  return "client" in engine
    ? readProcessStats(engine.client, engine.engineId, query, nowMs)
    : readContractProcessStats({ engine, runtime: reading.runtime }, query, nowMs)
}

/** The builds' turns: one at a time per engine, apart from the single reads of `oneAtATime`. */
const buildTurn = createOwnerGate()

const statsFloor = floor(readStats, {
  by: ({ counted }) => ({ ...counted }),
  // A build up to now as of its build holds nothing of a span asked from there or later.
  serves: ({ range }, { call: { from } }) => from === undefined || from < Date.parse(range.to),
  // Its 30 s run from its turn, while its range and its `asOf` name the call that waited for it.
  turn: () => buildTurn,
  holds: { answers: 4 },
})

const BARE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * An ISO 8601 input as an instant: a bare date the start of that day in the buckets' zone, so a
 * range of days is that zone's days; else the engine's reading of it (`toEngineDate`).
 */
function instantOf(input: string | undefined, timeZone: string): number | undefined {
  if (input === undefined) return undefined
  const date = BARE_DATE.exec(input.trim())
  if (date) return dayStartOf(Number(date[1]), Number(date[2]), Number(date[3]), timeZone)
  return engineDateMillis(toEngineDate(input)) ?? undefined
}

/** The range `args` ask for, as instants in the zone the runtime spells (the schema admits it). */
function askedOf(args: ProcessStatsArgs): BucketRequest {
  const timeZone = canonicalTimeZone(args.timeZone ?? DEFAULT_TIME_ZONE) ?? DEFAULT_TIME_ZONE
  const from = instantOf(args.from, timeZone)
  const to = instantOf(args.to, timeZone)
  return { bucket: args.bucket, timeZone, from, to }
}

type ServedRange = ProcessStatsData["range"]

/**
 * Where the range served differs from the one asked: an explicit `from` cut down to a whole minute,
 * an explicit `to` cut up to one or, where the cut brings it to now or later (`toNow`), read up to
 * now as of the build, which can end before the asked `to`.
 */
function cutOf(asked: BucketRequest, toNow: boolean, range: ServedRange): string | undefined {
  const [from, to] = [Date.parse(range.from), Date.parse(range.to)]
  const cuts: string[] = []
  if (asked.from !== undefined && from !== asked.from) cuts.push("from cut down to a whole minute")
  if (asked.to !== undefined && to !== asked.to) {
    const before = to < asked.to ? ", which ends before the asked to" : ""
    cuts.push(toNow ? `to read up to now as of the build${before}` : "to cut up to a whole minute")
  }
  return cuts.length > 0 ? cuts.join("; ") : undefined
}

/**
 * The numbers of `args` on `engine`: the build of their range its floor keeps that holds the span
 * asked, else one built in the builds' turn. A key the engine has no version of is a not-found
 * error, a range the buckets refuse a tool error naming the parameters.
 */
async function flooredStats(
  engine: StatsEngine,
  args: ProcessStatsArgs,
): Promise<ProcessStatsData> {
  const nowMs = Date.now()
  const asked = askedOf(args)
  const request = wholeMinutes(asked, nowMs)
  const { processDefinitionKey, tenantId } = args
  const answer = await statsFloor(engine, {
    counted: { processDefinitionKey, tenantId, ...request },
    call: { nowMs, range: bucketsOf(request, nowMs), from: asked.from },
  })
  const cut = cutOf(asked, request.to === undefined, answer.range)
  return cut === undefined ? answer : { ...answer, range: { ...answer.range, cut } }
}

/** The numbers of `args` on the Camunda 7 engine behind `client` (`flooredStats`). */
export function buildProcessStatsData(
  client: Client,
  engineId: string,
  args: ProcessStatsArgs,
): Promise<ProcessStatsData> {
  return flooredStats({ client, engineId }, args)
}

/**
 * The numbers of `args` on an engine the server reads through the engine contract, a Camunda 8
 * cluster (`flooredStats`). Like the contract's other builds it is no case of the honest-numbers
 * table, which breaks a Camunda 7 client's reads: its primary counts failing the call and its
 * diagram missing a part are tools/process-stats.cluster.test.ts'.
 */
export function clusterProcessStats(
  engine: ResolvedContractEngine,
  args: ProcessStatsArgs,
): Promise<ProcessStatsData> {
  return flooredStats(engine, args)
}
