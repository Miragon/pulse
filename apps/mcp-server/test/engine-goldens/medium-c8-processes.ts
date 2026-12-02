import { NOW } from "./goldens.js"
import { pathOf } from "./medium-rows.js"
import { ELEMENT_OF, PERIOD, type State, TIMES, type Version } from "./medium-world.js"

/**
 * The processes the medium Camunda 8 cluster (medium-c8-world.ts) holds beside the medium engine's,
 * and the states of their instances:
 * - `payment` (shape `outage`), whose card gateway failed: its latest version runs 15,500
 *   instances, 85 in a hundred of them with an incident at charge.
 * - `shipping` in two tenants (shape `tenants`), a key a cluster holds once per tenant: `us` runs
 *   the medium engine's diagram; `eu` deployed a version seven hours ago whose call activity binds
 *   billing by a version tag no billing carries, so of its 12,000 instances, started two seconds
 *   apart, 90 in a hundred stopped there with an incident of the call itself (`unbound`): a
 *   container past 10,000 incidents of its own, 10,800, more of them raised in the last hour than
 *   a cause's scan of 1,000 holds.
 * - `settlement` (shape `settlement`), whose one instance settles 12,000 order lines at once
 *   (medium-c8-settlement.ts).
 * - `refund` (shape `retired`), whose latest version was deleted with its instances: a cluster
 *   still lists it as the latest, `DELETED`, beside the version before it, whose instances ended.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** The tenants of `shipping`, and the cluster's name for no tenant. */
export const TENANTS = { default: "<default>", eu: "eu", us: "us" } as const

/**
 * The states of a cluster's instance: the medium engine's; at a call activity that binds no
 * process, its own incident there (`unbound`); settling the run's lines (`settling`).
 */
export type ClusterState = State | "unbound" | "settling"

/** What a read knows of a running instance of the cluster before it takes it. */
export interface ClusterFact {
  readonly state: ClusterState
  readonly slot: number
  readonly copy: boolean
}

/** Whether a read takes a running instance of the cluster. */
export type ClusterTake = (fact: ClusterFact) => boolean

/** The element an instance in a state waits at. */
export const ELEMENT_AT: Readonly<Record<ClusterState, string>> = {
  ...ELEMENT_OF,
  unbound: "callBilling",
  settling: "settle",
}

/** The elements an instance in a state passed before the one it waits at, in order. */
export function passedBefore(state: ClusterState): readonly string[] {
  if (state === "unbound") return pathOf("called")
  return state === "settling" ? ["start"] : pathOf(state)
}

/** A version of the cluster: the medium engine's, or one of its own processes'. */
export interface ClusterVersion extends Version {
  /** Its tenant, where not the default one. */
  readonly tenantId?: string
  /** How far apart its running instances started, where not the medium engine's 11 minutes. */
  readonly everyMs?: number
  /** Whether it was deleted: a cluster lists it in the state `DELETED`. */
  readonly deleted?: true
}

/** When the running instance `n` of a version started: the newest first. */
export function startedAt(version: ClusterVersion, n: number): number {
  if (version.everyMs === undefined) return TIMES.started(version, n)
  return NOW - 5 * MINUTE - n * version.everyMs - (version.index * 3 + version.version) * 1000
}

const factsBy = (stateOf: (slot: number) => ClusterState): readonly ClusterFact[] =>
  Array.from({ length: PERIOD }, (_, slot) => ({ state: stateOf(slot), slot, copy: false }))

/** The outage's states by slot: 85 failed at charge, ten retrying, five past it. */
const OUTAGE_FACTS = factsBy((slot) => {
  if (slot < 85) return "chargeFailed"
  return slot < 95 ? "charge" : "notify"
})

/** eu's shipping by slot: 90 stopped at the call it cannot bind, ten still in review. */
const UNBOUND_FACTS = factsBy((slot) => (slot < 90 ? "unbound" : "review"))

const SETTLING_FACTS = factsBy(() => "settling")

/** The facts of a version's instances by slot where not the medium engine's: undefined there. */
export function factsOf(version: ClusterVersion): readonly ClusterFact[] | undefined {
  if (version.key === "payment") return OUTAGE_FACTS
  if (version.key === "settlement") return SETTLING_FACTS
  return version.key === "shipping" && version.caller ? UNBOUND_FACTS : undefined
}

/** The version a call activity of eu's shipping binds billing by, which no billing carries. */
export const UNBOUND_TAG = "2026.11-eu"

type Of = Omit<Version, "key" | "index" | "id" | "deploymentId"> & Partial<ClusterVersion>

/** A version of the cluster's own process `key`, its id and deployment named after its tenant. */
function versionOf(key: string, index: number, of: Of): ClusterVersion {
  const version = String(of.version)
  const tenant = of.tenantId === undefined ? "" : `${of.tenantId}-`
  return {
    key,
    index,
    id: `${key}:${version}:${of.tenantId ?? key[0]}${version}`,
    deploymentId: `dep-${key}-${tenant}${version}`,
    ...of,
  }
}

/** Payment's versions: the latest one the outage hit, an older one still running a few. */
export function paymentVersions(index: number): ClusterVersion[] {
  const of = (version: number, running: number, ended: number) =>
    versionOf("payment", index, {
      version,
      latest: version === 3,
      caller: false,
      running,
      ended,
      deployed: NOW - (10 + (3 - version) * 25) * DAY,
    })
  return [of(1, 0, 30_000), of(2, 120, 80_000), of(3, 15_500, 40_000)]
}

/** Shipping in eu and in us: eu's latest version calls billing by a tag no billing carries. */
export function shippingVersions(index: number): ClusterVersion[] {
  const of = (tenantId: string, version: number, running: number, ended: number) => {
    const unbound = tenantId === TENANTS.eu && version === 2
    return versionOf("shipping", index + (tenantId === TENANTS.eu ? 0 : 1), {
      version,
      latest: version === 2,
      caller: unbound,
      running,
      ended,
      deployed: NOW - (unbound ? 7 * HOUR : 40 * DAY),
      tenantId,
      ...(unbound ? { everyMs: 2_000 } : {}),
    })
  }
  return [
    of(TENANTS.eu, 1, 40, 6_000),
    of(TENANTS.eu, 2, 12_000, 0),
    of(TENANTS.us, 1, 25, 9_000),
    of(TENANTS.us, 2, 900, 3_000),
  ]
}

/** The settlement process: its one version runs the run alone. */
export const settlementVersion = (index: number): ClusterVersion =>
  versionOf("settlement", index, {
    version: 1,
    latest: true,
    caller: false,
    running: 1,
    ended: 0,
    deployed: NOW - 10 * DAY,
  })

/** Refund's versions: the latest one deleted with its instances, the one before it kept, ended. */
export function refundVersions(index: number): ClusterVersion[] {
  const of = (version: number, ended: number) =>
    versionOf("refund", index, {
      version,
      latest: version === 2,
      caller: false,
      running: 0,
      ended,
      deployed: NOW - (10 + (2 - version) * 25) * DAY,
      ...(version === 2 ? { deleted: true } : {}),
    })
  return [of(1, 4_000), of(2, 0)]
}
