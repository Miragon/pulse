import { type Fact, factOf, runningSegments, type Take } from "./medium-query.js"
import type { Instance } from "./medium-rows.js"
import type { Segment } from "./medium-segments.js"
import { NOW } from "./goldens.js"
import { MediumWorld, PERIOD, Periodic, type State, TIMES, type Version } from "./medium-world.js"

/**
 * The medium Camunda 8 cluster of the request-count golden of Camunda 8
 * (request-counts-c8.golden.test.ts): the medium engine's world (medium-world.ts, its processes,
 * versions, instances and their states by slot) as a cluster on 8.9 holds it, plus `payment`,
 * whose card gateway failed: its latest version runs 15,500 instances, 85 in a hundred of them
 * with an incident at charge, so a cluster counts its incidents and its running instances only to
 * 10,000 (`COUNTED`, `hasMoreTotalItems`) and a read's capped count runs, answered exactly from
 * the statistics or as a lower bound. Two cap paths do not run: no container holds 10,000
 * incidents of its own, and no read pages past the 10,000th row. A cluster holds no copies: where
 * a calling instance waits on a billing instance whose charge failed, the incident is billing's
 * alone, and the caller's call activity and the caller show it as `hasIncident`, as the element
 * statistics count it at the call activity. Its keys are a cluster's, numbers past 2^51 (`BASE`):
 * each version's running instances from its span's start, its ended ones from the span's half,
 * each instance's element instances, jobs, incident, user task and variables in the keys after its
 * own (`PART`), so a key names one row. The rows are made when a read takes them
 * (medium-segments.ts), the REST answers are medium-c8-routes.ts', the laws
 * medium-c8-world.test.ts'.
 */

/** How many rows a cluster counts before it stops: past it a total is a lower bound. */
export const COUNTED = 10_000

const DAY = 24 * 60 * 60_000

/** A cluster's first key on partition 1 (2^51). */
const BASE = 2_251_799_813_685_248
/** The keys of one version: its running instances, then from the half its ended ones. */
const SPAN = 1_000_000_000
const ENDED_FROM = SPAN / 2
/** The keys of one instance: its own, then those of its rows. */
const STRIDE = 16
/** The definition keys, below every instance's. */
const DEFINITIONS = 4096

/** The rows of an instance by the key after its own (the instance's is its PROCESS element's). */
export const PART = {
  start: 1,
  review: 2,
  charge: 3,
  callBilling: 4,
  notify: 5,
  end: 6,
  chargeJob: 7,
  notifyJob: 8,
  incident: 9,
  task: 10,
  variables: 11,
} as const

/** An instance of the cluster, running or ended. */
export interface ClusterInstance extends Instance {
  readonly ended: boolean
}

/** A key's row: the instance it belongs to and which of its rows (0 the instance). */
export interface KeyedRow {
  readonly instance: ClusterInstance
  readonly part: number
}

/** The shape of one cluster: the medium engine's processes, and whether payment's gateway failed. */
export interface ClusterShape {
  readonly keys: number
  readonly outage: boolean
}

/** The outage's states by slot: 85 failed at charge, ten retrying, five past it. */
function outageState(slot: number): State {
  if (slot < 85) return "chargeFailed"
  return slot < 95 ? "charge" : "notify"
}

const OUTAGE_FACTS: readonly Fact[] = Array.from({ length: PERIOD }, (_, slot) => ({
  state: outageState(slot),
  slot,
  copy: false,
}))

/** Payment's versions: the latest one the outage hit, an older one still running a few. */
function paymentVersions(index: number): Version[] {
  const of = (version: number, running: number, ended: number): Version => ({
    key: "payment",
    index,
    version,
    id: `payment:${version}:p${version}`,
    latest: version === 3,
    caller: false,
    running,
    ended,
    deploymentId: `dep-payment-${version}`,
    deployed: NOW - (10 + (3 - version) * 25) * DAY,
  })
  return [of(1, 0, 30_000), of(2, 120, 80_000), of(3, 15_500, 40_000)]
}

/** One cluster of the world: the medium engine's versions, and payment's where its gateway failed. */
export class MediumCluster {
  readonly world: MediumWorld
  readonly versions: readonly Version[]
  private readonly ordinals: ReadonlyMap<Version, number>
  private readonly byKey: ReadonlyMap<string, Version>

  constructor(readonly shape: ClusterShape) {
    this.world = new MediumWorld({ keys: shape.keys })
    this.versions = [
      ...this.world.versions,
      ...(shape.outage ? paymentVersions(shape.keys + 1) : []),
    ]
    this.ordinals = new Map(this.versions.map((version, ordinal) => [version, ordinal]))
    this.byKey = new Map(this.versions.map((version) => [this.definitionKeyOf(version), version]))
  }

  /** The processes by their ids, in the order of their first version. */
  processes(): string[] {
    return [...new Set(this.versions.map(({ key }) => key))]
  }

  /** The versions of `process`, the newest first. */
  versionsOf(process: string): Version[] {
    return this.versions.filter(({ key }) => key === process).reverse()
  }

  definitionKeyOf(version: Version): string {
    return String(BASE + DEFINITIONS + this.ordinal(version))
  }

  /** The version a definition key names, or undefined. */
  versionOf(key: string): Version | undefined {
    return this.byKey.get(key)
  }

  isOutage = (version: Version) => version.key === "payment"

  /** An instance's key as a number: its version's span, then its number's stride. */
  keyNumberOf({ version, n, ended }: ClusterInstance): number {
    return BASE + (this.ordinal(version) + 1) * SPAN + (ended ? ENDED_FROM : 0) + n * STRIDE
  }

  keyOf = (instance: ClusterInstance, part = 0) => String(this.keyNumberOf(instance) + part)

  /** The row a key names, or undefined for a key the cluster never gave. */
  rowAt(key: string): KeyedRow | undefined {
    if (!/^\d{16}$/.test(key)) return undefined
    const offset = Number(key) - BASE - SPAN
    const version = this.versions[Math.floor(offset / SPAN)]
    if (offset < 0 || version === undefined) return undefined
    const inSpan = offset % SPAN
    const ended = inSpan >= ENDED_FROM
    const n = Math.floor((inSpan - (ended ? ENDED_FROM : 0)) / STRIDE)
    const held = n < (ended ? version.ended : version.running)
    return held ? { instance: { version, n, ended }, part: inSpan % STRIDE } : undefined
  }

  /** The state of a running instance; billing's follows its caller's, the outage's its slot. */
  factOf(instance: Instance): Fact {
    if (!this.isOutage(instance.version)) return factOf(this.world, instance)
    return OUTAGE_FACTS[instance.n % PERIOD]
  }

  /** The running instances of `version` that `take` takes, newest first, by the cluster's keys. */
  running(version: Version, take: Take): Segment<ClusterInstance>[] {
    const segments = this.isOutage(version)
      ? [outageSegment(version, take)]
      : runningSegments(this.world, version, take)
    return segments.map((segment) => this.keyed(segment, false))
  }

  /** The ended instances of `version`, newest first, by when they started and when they ended. */
  endedOf(version: Version): Segment<ClusterInstance> {
    const end = (m: number) => TIMES.ended(version, m)
    const start = (m: number) => end(m) - TIMES.duration
    return this.keyed(
      { count: version.ended, row: (m) => ({ version, n: m }), keys: { start, end } },
      true,
    )
  }

  /** The calling instance of a billing instance; none for another. */
  callerOf({ version, n, ended }: ClusterInstance): ClusterInstance | undefined {
    if (version.key !== "billing" || ended) return undefined
    return { ...this.world.callerOf(n), ended: false }
  }

  /** The billing instance a calling instance waits on; none for another. */
  calledBy(instance: ClusterInstance): ClusterInstance | undefined {
    if (instance.ended || this.factOf(instance).state !== "called") return undefined
    const n = this.world.calledBy(instance.version, instance.n)
    return { version: this.world.billing, n, ended: false }
  }

  /** A segment whose rows know whether they ended and whose `id` is their key. */
  private keyed(segment: Segment<Instance>, ended: boolean): Segment<ClusterInstance> {
    const row = (j: number) => ({ ...segment.row(j), ended })
    return {
      count: segment.count,
      row,
      keys: { ...segment.keys, id: (j) => this.keyNumberOf(row(j)) },
    }
  }

  private ordinal(version: Version): number {
    return this.ordinals.get(version) ?? -1
  }
}

/** The outage's running instances whose facts `take` takes, newest first. */
function outageSegment(version: Version, take: Take): Segment<Instance> {
  const slots = new Periodic(OUTAGE_FACTS.filter(take).map(({ slot }) => slot))
  const nOf = (j: number) => slots.nth(j)
  const start = (j: number) => TIMES.started(version, nOf(j))
  return {
    count: slots.below(version.running),
    row: (j) => ({ version, n: nOf(j) }),
    keys: { start, incident: (j) => start(j) + TIMES.incidentAfter },
  }
}

/** Whether an instance shows an incident: its own, or one in the instance it called. */
export const showsIncident = ({ state, copy }: Fact) =>
  copy || state === "chargeFailed" || state === "notifyFailed"

/** Whether an instance holds an incident of its own. */
export const ownsIncident = ({ state }: Fact) =>
  state === "chargeFailed" || state === "notifyFailed"
