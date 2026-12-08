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
 */

import { BpmnProcessId, ElementId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { type ClusterIncidentScan, walkClusterIncidents } from "../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import { partOf } from "../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { screenFloor } from "./screens/screen-floor.js"

export type { ClusterIncidentScan }

/** Its scans, which a write tool's answer on the cluster drops for every caller (S1 of #842). */
const scanFloor = screenFloor<ClusterIncidentScan>({ dropOnWrite: true })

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
export function scanClusterIncidents(
  engine: ResolvedContractEngine,
  { bpmnProcessId, runtime }: ScanRead = {},
): Promise<ClusterIncidentScan> {
  const filter = bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) }
  return scanFloor(engine, { bpmnProcessId }, () =>
    walkClusterIncidents(partOf(engine, runtime), filter),
  )
}

/**
 * The newest open incidents of `engine`, a cluster, raised at `elementId` with the engine's type
 * word `type` (C6's filters), across its processes: one scan in the floor's 30 s for every caller,
 * walked on the caller's `runtime`, whose cache of versions the reads after it share.
 */
export function scanClusterCause(
  engine: ResolvedContractEngine,
  cause: { readonly elementId: string; readonly type: string },
  runtime: ProcessRuntime = runtimeOf(engine),
): Promise<ClusterIncidentScan> {
  const filter = { elementId: ElementId(cause.elementId), type: cause.type }
  return scanFloor(engine, cause, () => walkClusterIncidents(runtime, filter))
}
