import type {
  Incident,
  IncidentFilter,
  PageCursor,
  PageRequest,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { C8Runtime } from "../c8-runtime.js"
import type {
  GoneVersionIncident,
  ScannedIncident,
  ScannedPage,
} from "../model/scanned-incidents.js"
import { TextOrder } from "./text-order.js"

export interface ClusterIncidentScan {
  readonly items: readonly Incident[]
  readonly truncated: boolean
  readonly gone?: readonly GoneVersionIncident[]
}

export interface IncidentScanOptions {
  readonly limit?: number
  readonly page?: number
}

type IncidentScanDepth = Required<IncidentScanOptions>

type ScanPages = (filter: IncidentFilter, page: PageRequest) => Promise<ScannedPage>

export class IncidentScans {
  static readonly LIMIT = 1_000
  static readonly PAGE = 100

  static async walk(
    runtime: ProcessRuntime,
    filter: IncidentFilter,
    options: IncidentScanOptions = {},
  ): Promise<ClusterIncidentScan> {
    const depth = IncidentScans.depthOf(options)
    const pages = IncidentScans.pagesOf(runtime)
    const items: Incident[] = []
    const gone: GoneVersionIncident[] = []
    let after: PageCursor | undefined
    for (;;) {
      const read = items.length + gone.length
      const page = await pages(filter, IncidentScans.pageAfter(depth, read, after))
      items.push(...page.items)
      gone.push(...page.gone)
      if (page.part === true) {
        return IncidentScans.scanOf(items, gone, true)
      }
      if (page.next === undefined) {
        return IncidentScans.scanOf(items, gone, false)
      }
      if (items.length + gone.length >= depth.limit) {
        return IncidentScans.scanOf(items, gone, true)
      }
      after = page.next
    }
  }

  static merged(scans: readonly ClusterIncidentScan[]): ClusterIncidentScan {
    return IncidentScans.scanOf(
      scans.flatMap(({ items }) => items),
      scans.flatMap(({ gone = [] }) => gone),
      scans.some(({ truncated }) => truncated),
    )
  }

  static incidentsOf({ items, gone = [] }: ClusterIncidentScan): ScannedIncident[] {
    const incidents: ScannedIncident[] = [...items, ...gone]
    return gone.length === 0
      ? incidents
      : incidents.sort((left, right) => TextOrder.compare(right.createdAt, left.createdAt))
  }

  private static depthOf({
    limit = IncidentScans.LIMIT,
    page = IncidentScans.PAGE,
  }: IncidentScanOptions): IncidentScanDepth {
    const depth = { limit, page }
    for (const [name, value] of Object.entries(depth)) {
      if (!Number.isSafeInteger(value) || value < 1) {
        throw new RangeError(
          `A scan's ${name} is a safe whole number of at least 1, not ${String(value)}.`,
        )
      }
    }
    return depth
  }

  private static pagesOf(runtime: ProcessRuntime): ScanPages {
    if (runtime instanceof C8Runtime) {
      return (filter, page) => runtime.scanIncidents(filter, page)
    }
    return async (filter, page) => ({ ...(await runtime.searchIncidents(filter, page)), gone: [] })
  }

  private static scanOf(
    items: readonly Incident[],
    gone: readonly GoneVersionIncident[],
    truncated: boolean,
  ): ClusterIncidentScan {
    return gone.length === 0 ? { items, truncated } : { items, truncated, gone }
  }

  private static pageAfter(
    depth: IncidentScanDepth,
    read: number,
    after: PageCursor | undefined,
  ): PageRequest {
    const limit = Math.min(depth.page, depth.limit - read)
    return after === undefined ? { limit } : { limit, after }
  }
}
