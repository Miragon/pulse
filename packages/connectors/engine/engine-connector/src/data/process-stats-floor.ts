/**
 * The floor under a process's numbers (`engine_process_stats`, F29, owner decision 2026-11-26): a
 * build reads up to a few hundred counts, so a caller's call of the same range gets the answer
 * built before while that stands: 30 s (SCREEN_FLOOR_MS) from its oldest read (`asOf`, `readAt`)
 * once it answered, and however long it waits its turn before (`waitsTurn`). It keys on the
 * process and range the build reads (the key and the tenant the call names, none for every
 * tenant), never the raw arguments: the zone as the runtime spells it, an explicit
 * `from` cut down and `to` cut up to a whole minute (`wholeMinutes`), a `to` the cut brings to now
 * or later as one left out, read up to now as of the build. So arguments a few milliseconds apart
 * share one build; the answer's `range` is the one served and `range.cut` says where it differs
 * from what the call asked, and a build up to a now at or before the asked `from` is never served:
 * the call takes it off the floor and asks again, until a build that holds its span answers, its
 * own at the latest. Builds go one at a time per engine through a gate of their own
 * (`createOwnerGate`), so distinct ranges queue instead of loading the engine at once, while the
 * single reads of `oneAtATime` (the Throughput statistics, a build's ranks) wait for no whole
 * build. The range, the last 24 hours and the `asOf` they bound are fixed when the call comes, and
 * a range the buckets refuse is refused then, before any wait in the queue. A Camunda 7 engine's
 * answers are kept per engine client and per CALLER (`callerCacheKey`: a renewed token reads anew);
 * a Camunda 8 cluster's per configured engine for every caller (`shared`, owner decision Q9 of
 * #767), since every caller reads it through the server's one client, its builds in their turn per
 * engine as well (data/contract/process-stats.ts reads them). A failed build is not kept, nor one
 * that misses a part (`withPartsWatched`; a cluster's diagram), and a write on the engine drops
 * every caller's answers of it (`dropOnWrite`), on a cluster too.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { engineDateMillis, toEngineDate } from "@miragon/pulse-c7-core"
import { type Reading, view } from "../lib/engine/floor.js"
import {
  createHeldCache,
  createOwnerGate,
  engineClientKey,
  type HeldCache,
  type HeldRead,
  runtimeEngineKey,
} from "../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { type WatchedAnswer, withPartsWatched } from "./answer-parts.js"
import { readContractProcessStats } from "./contract/process-stats.js"
import { type ProcessStatsData, readProcessStats, type StatsQuery } from "./process-stats-data.js"
import { SCREEN_FLOOR_MS } from "./screens/screen-floor.js"
import {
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

/**
 * The answers kept per engine and caller (past it the caller's least recently used one goes) and
 * the callers per engine (past it the least recently active caller's go): per engine at most
 * 4 × 32 (128) answers, as many as a cluster's callers share.
 */
const STATS_FLOOR_BOUNDS = { maxEntries: 4, maxCallers: 32 }

type StatsAnswer = WatchedAnswer<ProcessStatsData>

const FLOOR_OPTIONS = {
  ...STATS_FLOOR_BOUNDS,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  keep: ({ complete }: StatsAnswer) => complete,
  // Its time is its oldest read's (`asOf`, the statistics' at the latest): it ages with that read.
  readAt: ({ value }: StatsAnswer) => Date.parse(value.asOf),
  waitsTurn: true,
  dropOnWrite: true,
}

/** A Camunda 7 engine's answers, each caller's apart. */
const statsFloor = createHeldCache<StatsAnswer>(FLOOR_OPTIONS)

/** A cluster's answers, every caller's alike (owner decision Q9 of #767). */
const clusterFloor = createHeldCache<StatsAnswer>({ ...FLOOR_OPTIONS, shared: true })

/** The builds' turns: one at a time per engine, apart from the single reads of `oneAtATime`. */
const buildTurn = createOwnerGate()

/** How one engine's numbers are built and kept: what they key on, their floor, their build. */
interface StatsBuild {
  readonly owner: object
  readonly floor: HeldCache<StatsAnswer>
  readonly read: (query: StatsQuery, nowMs: number) => Promise<StatsAnswer>
}

/** A Camunda 7 engine's: over its client, per caller, each part watched. */
const c7Build = (client: Client, engineId: string): StatsBuild => ({
  owner: engineClientKey(client),
  floor: statsFloor,
  read: (query, nowMs) =>
    withPartsWatched(client, (watched) => readProcessStats(watched, engineId, query, nowMs)),
})

/** A cluster's numbers, whose `asOf` is their oldest read's. */
const contractStats = view(
  (reading: Reading<ResolvedContractEngine>, asked: { query: StatsQuery; nowMs: number }) =>
    readContractProcessStats(reading, asked.query, asked.nowMs),
)

/** A cluster's: through the engine contract, for every caller. */
const clusterBuild = (engine: ResolvedContractEngine): StatsBuild => ({
  owner: runtimeEngineKey(engine),
  floor: clusterFloor,
  read: async (query, nowMs) => ({
    value: await contractStats(engine, { query, nowMs }),
    complete: true,
  }),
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
 * Whether the answer's `range` holds the span asked: a build up to now as of its build, kept or
 * still out when the call joined it, holds none of it where the asked `from` lies at or past its
 * `to`.
 */
const holds = (range: ServedRange, asked: BucketRequest) =>
  asked.from === undefined || asked.from < Date.parse(range.to)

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
 * The first answer of `floored` that holds the span `asked`. One that does not (a build up to a now
 * at or before the asked `from`, another call's) is let go and the floor asked again: a build this
 * call joined while it was out comes back as kept, and a kept answer the call is handed it takes
 * off (`HeldRead.release`), so the next build, this call's own at the latest, answers the key and
 * holds the span. Each answer passed over was built by a call that came before this one, so the
 * turns end.
 */
async function holdingAnswer(
  floored: () => HeldRead<StatsAnswer>,
  asked: BucketRequest,
): Promise<ProcessStatsData> {
  const kept = floored()
  const { value } = await kept.read
  if (holds(value.range, asked)) return value
  kept.release()
  return holdingAnswer(floored, asked)
}

/**
 * The numbers of `args` by `build`: the build of their range its floor keeps that still answers
 * and holds the span asked, else one built in the builds' turn (`holdingAnswer`). A key the engine
 * has no version of is a not-found error, a range the buckets refuse a tool error naming the
 * parameters.
 */
async function flooredStats(build: StatsBuild, args: ProcessStatsArgs): Promise<ProcessStatsData> {
  const nowMs = Date.now()
  const asked = askedOf(args)
  const request = wholeMinutes(asked, nowMs)
  const range = bucketsOf(request, nowMs)
  const { processDefinitionKey, tenantId } = args
  const { bucket, timeZone } = request
  const id = JSON.stringify([
    processDefinitionKey,
    tenantId ?? null,
    request.from,
    request.to,
    bucket,
    timeZone,
  ])
  const query = {
    processDefinitionKey,
    ...(tenantId === undefined ? {} : { tenantId }),
    range,
    bucket,
    timeZone,
  }
  const floored = () =>
    build.floor(build.owner, id, () => buildTurn(build.owner, () => build.read(query, nowMs)))
  const value = await holdingAnswer(floored, asked)
  const cut = cutOf(asked, request.to === undefined, value.range)
  return cut === undefined ? value : { ...value, range: { ...value.range, cut } }
}

/** The numbers of `args` on the Camunda 7 engine behind `client` (`flooredStats`). */
export function buildProcessStatsData(
  client: Client,
  engineId: string,
  args: ProcessStatsArgs,
): Promise<ProcessStatsData> {
  return flooredStats(c7Build(client, engineId), args)
}

/**
 * The numbers of `args` on an engine the server reads through the engine contract, a Camunda 8
 * cluster (`flooredStats`, data/contract/process-stats.ts). Like the contract's other builds it is
 * no case of the honest-numbers table, which breaks a Camunda 7 client's reads: its primary counts
 * failing the call and its diagram missing a part are tools/process-stats.cluster.test.ts'.
 */
export function clusterProcessStats(
  engine: ResolvedContractEngine,
  args: ProcessStatsArgs,
): Promise<ProcessStatsData> {
  return flooredStats(clusterBuild(engine), args)
}
