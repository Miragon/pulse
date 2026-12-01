import type {
  Incident,
  IncidentCount,
  IncidentFilter,
  IncidentId,
  Page,
  PageRequest,
} from "@miragon/pulse-engine-core"
import { Incidents } from "../mapping/incidents.js"
import { Keys } from "../mapping/keys.js"
import { PageCursors } from "../mapping/page-cursors.js"
import {
  PastTheCapError,
  type CamundaClient,
  type IncidentView,
  type SearchPage,
  type Window,
} from "../rest/index.js"
import type { DefinitionRefsCache } from "./definition-refs-cache.js"
import { FewAtOnce } from "./few-at-once.js"
import { IncidentFilters } from "../mapping/incident-filters.js"

const MOST_SKIPPED = 100

export class IncidentSearch {
  constructor(
    private readonly client: CamundaClient,
    private readonly definitions: DefinitionRefsCache,
  ) {}

  async search(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>> {
    const query = IncidentFilters.of(filter)
    if (query === undefined) {
      return { items: [] }
    }
    const items: Incident[] = []
    let seen = PageCursors.seenBefore(page.after)
    let skipped = 0
    let window = PageCursors.windowOf(page.limit, page.after)
    for (;;) {
      const answer = await this.client.incidents(query, window)
      const named = await this.incidentsOf(answer.items)
      items.push(...named)
      seen += answer.items.length
      skipped += answer.items.length - named.length
      const after = IncidentSearch.afterOf(answer, window, seen)
      if (after === undefined) {
        return { items }
      }
      if (items.length >= page.limit) {
        return { items, next: PageCursors.next(seen, after) }
      }
      IncidentSearch.refillable(skipped)
      window = { limit: page.limit - items.length, after }
    }
  }

  async count(filter: IncidentFilter): Promise<IncidentCount> {
    const query = IncidentFilters.of(filter)
    if (query === undefined) {
      return { count: 0 }
    }
    const answer = await this.client.incidents(query, { limit: 0 })
    return answer.capped ? { count: answer.total, atLeast: true } : { count: answer.total }
  }

  async get(incidentId: IncidentId): Promise<Incident | undefined> {
    const view = Keys.isKey(incidentId) ? await this.client.incident(incidentId) : undefined
    if (view === undefined || !Incidents.isOpen(view)) {
      return undefined
    }
    const definition = await this.definitions.of(view.definitionKey)
    return definition === undefined ? undefined : Incidents.of(view, definition)
  }

  private async incidentsOf(views: readonly IncidentView[]): Promise<Incident[]> {
    const keys = [...new Set(views.map((view) => view.definitionKey))]
    const definitions = new Map(
      await FewAtOnce.map(keys, async (key) => [key, await this.definitions.of(key)] as const),
    )
    return views.flatMap((view) => {
      const definition = definitions.get(view.definitionKey)
      return definition === undefined ? [] : [Incidents.of(view, definition)]
    })
  }

  private static afterOf(
    answer: SearchPage<IncidentView>,
    window: Window,
    seen: number,
  ): string | undefined {
    const more = answer.items.length === window.limit && (answer.capped || seen < answer.total)
    return more ? answer.endCursor : undefined
  }

  private static refillable(skipped: number): void {
    if (skipped > MOST_SKIPPED) {
      throw new PastTheCapError(
        `The cluster lists more than ${String(MOST_SKIPPED)} open incidents of versions it no longer answers before a page fills, more than Pulse skips for one page.`,
      )
    }
  }
}
