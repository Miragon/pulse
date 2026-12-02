import { factOf, runningSegments } from "./medium-query.js"
import type { Instance } from "./medium-rows.js"
import type { Segment } from "./medium-segments.js"
import { MediumWorld, PERIOD, Periodic, TIMES } from "./medium-world.js"
import {
  type ClusterFact,
  type ClusterTake,
  type ClusterVersion,
  factsOf,
  paymentVersions,
  refundVersions,
  settlementVersion,
  shippingVersions,
  startedAt,
  TENANTS,
} from "./medium-c8-processes.js"
import { RUN_KEYS, type RunOf, runIncidents } from "./medium-c8-settlement.js"

/**
 * The medium Camunda 8 cluster of the request-count golden of Camunda 8
 * (request-counts-c8.golden.test.ts): the medium engine's world (medium-world.ts, its processes,
 * versions, instances and their states by slot) as a cluster on 8.9 holds it, plus processes of its
 * own by its shape (medium-c8-processes.ts): `payment`, whose outage puts 13,175 open incidents on
 * its latest version; `shipping` in the tenants eu and us, where eu's call activity stopped past
 * 10,000 incidents of its own; the settlement run, one instance of 12,000 order lines
 * (medium-c8-settlement.ts); `refund`, whose latest version was deleted, so a list of processes
 * reads its versions to find the one it shows. So a cluster counts past 10,000 (`COUNTED`,
 * `hasMoreTotalItems`) and every cap path runs: a capped count answered exactly from the statistics
 * or as a lower bound, a container left undivided, an instance's lists read to their 10,000th row
 * and cut there. A cluster holds no copies: where a calling instance waits on a billing instance
 * whose charge failed, the incident is billing's alone, and the caller's call activity and the
 * caller show it as `hasIncident`, as the element statistics count it at the call activity. Its
 * keys are a cluster's, numbers past 2^51 (`BASE`): each version's running instances from its
 * span's start, its ended ones from the span's half, each instance's element instances, jobs,
 * incident, user task and variables in the keys after its own (`PART`; the run's lines after
 * those), so a key names one row. The rows are made when a read takes them (medium-segments.ts),
 * the REST answers are medium-c8-routes.ts', the laws medium-c8-world.test.ts' and
 * medium-c8-world.caps.test.ts'.
 */

/** How many rows a cluster counts before it stops: past it a total is a lower bound. */
export const COUNTED = 10_000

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
  readonly version: ClusterVersion
  readonly ended: boolean
}

/** A key's row: the instance it belongs to and which of its rows (0 the instance). */
export interface KeyedRow {
  readonly instance: ClusterInstance
  readonly part: number
}

/** An open incident of the cluster: its instance's own, or a failed line of the settlement run. */
export interface OpenIncident {
  readonly instance: ClusterInstance
  readonly line?: number
}

/** The shape of one cluster: the medium engine's processes, and those of its own it holds. */
export interface ClusterShape {
  readonly keys: number
  /** `payment`, whose card gateway failed. */
  readonly outage: boolean
  /** `shipping` in the tenants eu and us. */
  readonly tenants?: true
  /** The settlement run. */
  readonly settlement?: true
  /** `refund`, whose latest version was deleted. */
  readonly retired?: true
}

/** One cluster of the world: the medium engine's versions, and those of its own its shape holds. */
export class MediumCluster {
  readonly world: MediumWorld
  readonly versions: readonly ClusterVersion[]
  private readonly ordinals: ReadonlyMap<ClusterVersion, number>
  private readonly byKey: ReadonlyMap<string, ClusterVersion>

  constructor(readonly shape: ClusterShape) {
    this.world = new MediumWorld({ keys: shape.keys })
    this.versions = [
      ...this.world.versions,
      ...(shape.outage ? paymentVersions(shape.keys + 1) : []),
      ...(shape.tenants ? shippingVersions(shape.keys + 2) : []),
      ...(shape.settlement ? [settlementVersion(shape.keys + 4)] : []),
      ...(shape.retired ? refundVersions(shape.keys + 5) : []),
    ]
    this.ordinals = new Map(this.versions.map((version, ordinal) => [version, ordinal]))
    this.byKey = new Map(this.versions.map((version) => [this.definitionKeyOf(version), version]))
  }

  /** The processes by their ids, in the order of their first version. */
  processes(): string[] {
    return [...new Set(this.versions.map(({ key }) => key))]
  }

  /** The tenants the cluster holds versions in, in the order of their first version. */
  tenants(): string[] {
    return [...new Set(this.versions.map(tenantOf))]
  }

  /** The tenants of `process`, in the order of their first version. */
  tenantsOf(process: string): string[] {
    return [...new Set(this.versionsOf(process).reverse().map(tenantOf))]
  }

  /** The versions of `process`, the newest first, in every tenant or in `tenantId`'s alone. */
  versionsOf(process: string, tenantId?: string): ClusterVersion[] {
    return this.versions
      .filter(({ key }) => key === process)
      .filter((version) => tenantId === undefined || tenantOf(version) === tenantId)
      .reverse()
  }

  definitionKeyOf(version: ClusterVersion): string {
    return String(BASE + DEFINITIONS + this.ordinal(version))
  }

  /** The version a definition key names, or undefined. */
  versionOf(key: string): ClusterVersion | undefined {
    return this.byKey.get(key)
  }

  isOutage = (version: ClusterVersion) => version.key === "payment"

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
    // The settlement run's rows lie in the keys after its own (medium-c8-settlement.ts).
    if (version.key === "settlement" && inSpan < RUN_KEYS) {
      return { instance: { version, n: 0, ended: false }, part: inSpan }
    }
    const ended = inSpan >= ENDED_FROM
    const n = Math.floor((inSpan - (ended ? ENDED_FROM : 0)) / STRIDE)
    const held = n < (ended ? version.ended : version.running)
    return held ? { instance: { version, n, ended }, part: inSpan % STRIDE } : undefined
  }

  /** The state of a running instance: billing's follows its caller's, the cluster's own their slot. */
  factOf(instance: ClusterInstance): ClusterFact {
    const facts = factsOf(instance.version)
    return facts === undefined ? factOf(this.world, instance) : facts[instance.n % PERIOD]
  }

  /** The running instances of `version` that `take` takes, newest first, by the cluster's keys. */
  running(version: ClusterVersion, take: ClusterTake): Segment<ClusterInstance>[] {
    const facts = factsOf(version)
    const segments =
      facts === undefined
        ? runningSegments(this.world, version, take)
        : [factSegment(version, facts, take)]
    return segments.map((segment) => this.keyed(version, segment, false))
  }

  /**
   * The open incidents of `version` whose instances `take` takes, newest first: an instance's own,
   * one a failed line of the settlement run.
   */
  incidents(version: ClusterVersion, take: ClusterTake): Segment<OpenIncident>[] {
    return this.running(version, take).map((segment) => this.incidentsIn(segment))
  }

  /** The open incidents of the instances of a segment: the run's failed lines where it is the run. */
  incidentsIn(segment: Segment<ClusterInstance>): Segment<OpenIncident> {
    const run = segment.count === 0 ? undefined : this.runOf(segment.row(0))
    if (run === undefined) return { ...segment, row: (j) => ({ instance: segment.row(j) }) }
    const lines = runIncidents(run)
    return { ...lines, row: (j) => ({ instance: segment.row(0), line: lines.row(j) }) }
  }

  /** The settlement run an instance is: its key, start, definition and tenant; none for another. */
  runOf(instance: ClusterInstance): RunOf | undefined {
    if (instance.version.key !== "settlement" || instance.ended) return undefined
    return {
      key: this.keyNumberOf(instance),
      started: startedAt(instance.version, instance.n),
      definitionKey: this.definitionKeyOf(instance.version),
      tenantId: tenantOf(instance.version),
    }
  }

  /** The ended instances of `version`, newest first, by when they started and when they ended. */
  endedOf(version: ClusterVersion): Segment<ClusterInstance> {
    const end = (m: number) => TIMES.ended(version, m)
    const start = (m: number) => end(m) - TIMES.duration
    return this.keyed(
      version,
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

  /** A segment of `version` whose rows know whether they ended and whose `id` is their key. */
  private keyed(
    version: ClusterVersion,
    segment: Segment<Instance>,
    ended: boolean,
  ): Segment<ClusterInstance> {
    const row = (j: number) => ({ version, n: segment.row(j).n, ended })
    return {
      count: segment.count,
      row,
      keys: { ...segment.keys, id: (j) => this.keyNumberOf(row(j)) },
    }
  }

  private ordinal(version: ClusterVersion): number {
    return this.ordinals.get(version) ?? -1
  }
}

/** A version's tenant: the cluster's default tenant where it names none. */
export const tenantOf = (version: ClusterVersion) => version.tenantId ?? TENANTS.default

/** The running instances of a version of the cluster's own whose facts `take` takes, newest first. */
function factSegment(
  version: ClusterVersion,
  facts: readonly ClusterFact[],
  take: ClusterTake,
): Segment<Instance> {
  const slots = new Periodic(facts.filter(take).map(({ slot }) => slot))
  const nOf = (j: number) => slots.nth(j)
  const start = (j: number) => startedAt(version, nOf(j))
  return {
    count: slots.below(version.running),
    row: (j) => ({ version, n: nOf(j) }),
    keys: { start, incident: (j) => start(j) + TIMES.incidentAfter },
  }
}

/** Whether an instance holds an incident of its own. */
export const ownsIncident = ({ state }: ClusterFact) =>
  state === "chargeFailed" ||
  state === "notifyFailed" ||
  state === "unbound" ||
  state === "settling"

/** Whether an instance shows an incident: its own, or one in the instance it called. */
export const showsIncident = (fact: ClusterFact) => fact.copy || ownsIncident(fact)
