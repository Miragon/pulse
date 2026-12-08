/**
 * A Camunda 8 cluster's newest open incidents, the one scan its status reads (#767, slice B6):
 * `engine_status`, the web app's verdict feed and the cockpit's health, incidents and process.
 * The walk is c8-core's (`IncidentScans`, #841 J1, through `walkClusterIncidents`): the contract's
 * incident search, newest first, 100 a page (the page c8-core's skip cap is sized to), at most
 * 1,000 incidents, the cut named (`truncated`), what it counts then a lower bound. The server keeps
 * its floor and its runtime: a scan walks on ONE runtime, so c8-core's cache of the versions its
 * rows name holds across the pages, and stands on the screens' floor of 30 s, per engine and
 * process, which every caller shares (owner decision Q9: every caller reads a cluster through the
 * server's one client), as the one floored scan of Camunda 7's verdict feed does per caller
 * (screens/verdict-data.ts), until a write tool answered on the cluster (`dropOnWrite`), as
 * Camunda 7's health goes. A cause's scan (`scanClusterCause`) walks the same way over the
 * incidents of one element and type, the cockpit's cause view's (#767, slice C7).
 *
 * The cause list (#671, slice S5) reads its scans by the whole filter it pushes down
 * (`scanClusterFiltered`), each kept under the key of that filter, so the whole cluster, a process
 * and an element's incidents of one type keep the keys and the floor's entries above: the
 * unfiltered list costs nothing within 30 s after the start page, nor does a cause the cockpit's
 * cause view just read. A tenant, a process with an element or a type, and a time they were raised
 * before each get a key and a scan of their own. Each scan keeps when it began, which a list that
 * builds on it names as its time where it is the older of its reads.
 */

import {
  BpmnProcessId,
  ElementId,
  type IncidentFilter,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { type ClusterIncidentScan, walkClusterIncidents } from "../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import { partOf } from "../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { screenFloor } from "./screens/screen-floor.js"

export type { ClusterIncidentScan }

/** A scan and when it began. */
export interface TimedScan {
  readonly scan: ClusterIncidentScan
  readonly asOf: Date
}

/** Its scans, which a write tool's answer on the cluster drops for every caller (S1 of #842). */
const scanFloor = screenFloor<TimedScan>({ dropOnWrite: true })

/**
 * The floor's key of a read by `filter`: its fields in one order, each where it is given, so the
 * whole cluster's scan is `{}`, a process's `{ bpmnProcessId }` and a cause's `{ elementId, type }`;
 * Camunda 7's walks and the counts of the cause list key alike.
 */
export function incidentFilterKey(filter: IncidentFilter): object {
  const { bpmnProcessId, tenantId, elementId, type, createdBefore } = filter
  const fields = { bpmnProcessId, tenantId, elementId, type, createdBefore }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
}

/** How a scan is read: the clock its time is read by, and what it checks first on a miss. */
interface ScanTiming {
  readonly now?: () => Date
  readonly before?: (runtime: ProcessRuntime) => Promise<void>
}

/** The scan of `filter` on `engine` through `runtime`: one in the floor's 30 s for every caller. */
function scanned(
  engine: ResolvedContractEngine,
  filter: IncidentFilter,
  runtime: () => ProcessRuntime,
  { now = () => new Date(), before }: ScanTiming = {},
): Promise<TimedScan> {
  return scanFloor(engine, incidentFilterKey(filter), async () => {
    const walked = runtime()
    await before?.(walked)
    const asOf = now()
    return { scan: await walkClusterIncidents(walked, filter), asOf }
  })
}

/** What a scan reads: one process's versions, else the whole cluster, and the call's runtime. */
interface ScanRead {
  readonly bpmnProcessId?: string
  /** The call's runtime, whose cache of versions its other reads share; on a miss one of its own. */
  readonly runtime?: ProcessRuntime
}

/**
 * The newest open incidents of `engine`, a cluster, of one process's versions in every tenant
 * (`bpmnProcessId`), else of the whole cluster: one scan in the floor's 30 s for every caller,
 * walked on the call's `runtime` where it names one.
 */
export async function scanClusterIncidents(
  engine: ResolvedContractEngine,
  { bpmnProcessId, runtime }: ScanRead = {},
): Promise<ClusterIncidentScan> {
  const filter = bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) }
  const { scan } = await scanned(engine, filter, () => partOf(engine, runtime))
  return scan
}

/**
 * The newest open incidents of `engine`, a cluster, raised at `elementId` with the engine's type
 * word `type` (C6's filters), across its processes: one scan in the floor's 30 s for every caller,
 * walked on the caller's `runtime`, whose cache of versions the reads after it share.
 */
export async function scanClusterCause(
  engine: ResolvedContractEngine,
  cause: { readonly elementId: string; readonly type: string },
  runtime: ProcessRuntime = runtimeOf(engine),
): Promise<ClusterIncidentScan> {
  const filter = { elementId: ElementId(cause.elementId), type: cause.type }
  const { scan } = await scanned(engine, filter, () => runtime)
  return scan
}

/**
 * How a filtered scan is read: the call's runtime, the clock its time is read by, and what it
 * checks through that runtime before it walks, on a miss alone (a type the cluster's version lacks).
 */
interface FilteredRead extends ScanTiming {
  /** The call's runtime, whose cache of versions its other reads share; on a miss one of its own. */
  readonly runtime?: ProcessRuntime
}

/**
 * The newest open incidents of `engine`, a cluster, by the whole of `filter` (a process, a tenant,
 * an element, a type, a time they were raised before), with when the scan began: one scan in the
 * floor's 30 s for every caller, the very scan of the whole cluster, a process or a cause where
 * `filter` names no more, walked on the call's `runtime` where it names one.
 */
export function scanClusterFiltered(
  engine: ResolvedContractEngine,
  filter: IncidentFilter,
  { runtime, ...timing }: FilteredRead = {},
): Promise<TimedScan> {
  return scanned(engine, filter, () => partOf(engine, runtime), timing)
}
