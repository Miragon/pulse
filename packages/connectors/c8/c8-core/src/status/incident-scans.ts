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

export class IncidentScans {
  static readonly LIMIT = 1_000
  static readonly PAGE = 100

  static async walk(runtime: ProcessRuntime, filter: IncidentFilter): Promise<ClusterIncidentScan> {
    const items: Incident[] = []
    let after: PageCursor | undefined
    for (;;) {
      const page = await runtime.searchIncidents(filter, IncidentScans.pageAfter(items, after))
      items.push(...page.items)
      if (page.part === true) {
        return { items, truncated: true }
      }
      if (page.next === undefined) {
        return { items, truncated: false }
      }
      if (items.length >= IncidentScans.LIMIT) {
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

  private static pageAfter(read: readonly Incident[], after: PageCursor | undefined): PageRequest {
    const limit = Math.min(IncidentScans.PAGE, IncidentScans.LIMIT - read.length)
    return after === undefined ? { limit } : { limit, after }
  }
}
