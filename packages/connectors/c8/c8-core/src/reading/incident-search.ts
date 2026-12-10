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
import type { GoneVersionIncident, ScannedPage } from "../model/scanned-incidents.js"
import type { CamundaClient, IncidentView } from "../rest/index.js"
import type { DefinitionRefsCache } from "./definition-refs-cache.js"
import { IncidentFilters } from "../mapping/incident-filters.js"
import { RefilledPages } from "./refilled-pages.js"

interface Named {
  readonly items: Incident[]
  readonly gone: GoneVersionIncident[]
}

const SKIPPED = "open incidents of versions it no longer answers"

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
    return RefilledPages.of(
      {
        skipped: SKIPPED,
        read: (window) => this.client.incidents(query, window),
        named: async (views: readonly IncidentView[]) => (await this.namedOf(views)).items,
      },
      page,
    )
  }

  async scan(filter: IncidentFilter, page: PageRequest): Promise<ScannedPage> {
    const query = IncidentFilters.of(filter)
    if (query === undefined) {
      return { items: [], gone: [] }
    }
    const window = PageCursors.windowOf(page.limit, page.after)
    const answer = await this.client.incidents(query, window)
    const named = await this.namedOf(answer.items)
    const seen = PageCursors.seenBefore(page.after) + answer.items.length
    const after = RefilledPages.afterOf(answer, window, seen)
    return after === undefined ? named : { ...named, next: PageCursors.next(seen, after) }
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

  private async namedOf(views: readonly IncidentView[]): Promise<Named> {
    const definitions = await this.definitions.ofEach(
      views.map((view) => ({ key: view.definitionKey, bpmnProcessId: view.bpmnProcessId })),
    )
    const named: Named = { items: [], gone: [] }
    for (const view of views) {
      const definition = definitions.get(view.definitionKey)
      if (definition === undefined) {
        named.gone.push(Incidents.ofGoneVersion(view))
      } else {
        named.items.push(Incidents.of(view, definition))
      }
    }
    return named
  }
}
