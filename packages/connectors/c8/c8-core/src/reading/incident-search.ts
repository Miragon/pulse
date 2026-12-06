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
import type { CamundaClient, IncidentView } from "../rest/index.js"
import type { DefinitionRefsCache } from "./definition-refs-cache.js"
import { IncidentFilters } from "../mapping/incident-filters.js"
import { RefilledPages } from "./refilled-pages.js"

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
        named: (views: readonly IncidentView[]) => this.incidentsOf(views),
      },
      page,
    )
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
    const definitions = await this.definitions.ofEach(
      views.map((view) => ({ key: view.definitionKey, bpmnProcessId: view.bpmnProcessId })),
    )
    return views.flatMap((view) => {
      const definition = definitions.get(view.definitionKey)
      return definition === undefined ? [] : [Incidents.of(view, definition)]
    })
  }
}
