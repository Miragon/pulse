/**
 * A Camunda 8 cluster's newest open incidents, the one scan its status reads (#767, slice B6):
 * `engine_status`, the web app's verdict feed and, later, the cockpit's health. The contract's
 * incident search, newest first, walked page by page on ONE runtime, so c8-core's cache of the
 * versions its rows name holds across the pages and a version is read once per scan, up to
 * `CLUSTER_SCAN_LIMIT`, lower than Camunda 7's 2,000 (`CLUSTER_SCAN_LIMIT` of cluster-scan.ts)
 * since every row names its version through a read of its own; where it stops before the cluster's
 * last incident it says so (`truncated`), and what it counts is a lower bound. A page asks for 100
 * incidents, the largest page any surface asks for, which c8-core's skip cap is sized to: it fills
 * a page past at most 100 rows of versions the cluster no longer answers, so a larger page would
 * fail the scan where the incident screen reads the same rows. A cluster holds no
 * copy of an incident, so every incident is a root incident. It stands on the screens' floor of
 * 30 s, per engine and process, which every caller shares (owner decision Q9: every caller reads a
 * cluster through the server's one client), as the one floored scan of Camunda 7's verdict feed
 * does per caller (screens/verdict-data.ts). A cause's scan (`scanClusterCause`) walks the same way
 * over the incidents of one element and type, the cockpit's cause view's (#767, slice C7).
 */

import {
  BpmnProcessId,
  ElementId,
  type Incident,
  type IncidentFilter,
  type PageCursor,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import { partOf } from "../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { screenFloor } from "./screens/screen-floor.js"

/** The incidents a scan reads at most, newest first. */
export const CLUSTER_SCAN_LIMIT = 1_000

/** The incidents a page of the scan asks for: no more than c8-core skips rows for to fill one. */
const SCAN_PAGE = 100

/** A cluster's newest open incidents, whole or `truncated` where the scan stopped before its last. */
export interface ClusterIncidentScan {
  readonly items: readonly Incident[]
  readonly truncated: boolean
}

const scanFloor = screenFloor<ClusterIncidentScan>()

/** The newest open incidents `runtime` lists by `filter`. */
async function walk(runtime: ProcessRuntime, filter: IncidentFilter): Promise<ClusterIncidentScan> {
  const items: Incident[] = []
  let after: PageCursor | undefined
  for (;;) {
    const limit = Math.min(SCAN_PAGE, CLUSTER_SCAN_LIMIT - items.length)
    const page = await runtime.searchIncidents(
      filter,
      after === undefined ? { limit } : { limit, after },
    )
    items.push(...page.items)
    if (page.part === true) return { items, truncated: true }
    if (page.next === undefined) return { items, truncated: false }
    if (items.length >= CLUSTER_SCAN_LIMIT) return { items, truncated: true }
    after = page.next
  }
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
export function scanClusterIncidents(
  engine: ResolvedContractEngine,
  { bpmnProcessId, runtime }: ScanRead = {},
): Promise<ClusterIncidentScan> {
  const filter = bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) }
  return scanFloor(engine, { bpmnProcessId }, () => walk(partOf(engine, runtime), filter))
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
  return scanFloor(engine, cause, () => walk(runtime, filter))
}
