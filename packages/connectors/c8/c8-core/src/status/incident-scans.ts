import type {
  Incident,
  IncidentFilter,
  PageCursor,
  PageRequest,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"

export interface ClusterIncidentScan {
  readonly items: readonly Incident[]
  readonly truncated: boolean
}

export interface IncidentScanOptions {
  readonly limit?: number
  readonly page?: number
}

type IncidentScanDepth = Required<IncidentScanOptions>

export class IncidentScans {
  static readonly LIMIT = 1_000
  static readonly PAGE = 100

  static async walk(
    runtime: ProcessRuntime,
    filter: IncidentFilter,
    options: IncidentScanOptions = {},
  ): Promise<ClusterIncidentScan> {
    const depth = IncidentScans.depthOf(options)
    const items: Incident[] = []
    let after: PageCursor | undefined
    for (;;) {
      const page = await runtime.searchIncidents(
        filter,
        IncidentScans.pageAfter(depth, items, after),
      )
      items.push(...page.items)
      if (page.part === true) {
        return { items, truncated: true }
      }
      if (page.next === undefined) {
        return { items, truncated: false }
      }
      if (items.length >= depth.limit) {
        return { items, truncated: true }
      }
      after = page.next
    }
  }

  static merged(scans: readonly ClusterIncidentScan[]): ClusterIncidentScan {
    return {
      items: scans.flatMap(({ items }) => items),
      truncated: scans.some(({ truncated }) => truncated),
    }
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

  private static pageAfter(
    depth: IncidentScanDepth,
    read: readonly Incident[],
    after: PageCursor | undefined,
  ): PageRequest {
    const limit = Math.min(depth.page, depth.limit - read.length)
    return after === undefined ? { limit } : { limit, after }
  }
}
