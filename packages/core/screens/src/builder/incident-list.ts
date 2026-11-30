import type {
  DefinitionId,
  DefinitionSummary,
  Incident,
  Page,
  PageCursor,
} from "@miragon/pulse-engine-core"
import { ProcessOrder, type ProcessRank } from "../format/process-order.js"
import type {
  IncidentListFacts,
  IncidentListModel,
  IncidentListReads,
  IncidentListRequest,
  IncidentPageReads,
  IncidentTotalsModel,
} from "./incident-list-model.js"

export class IncidentList {
  static readonly PAGE_SIZE = 50

  static async read(
    engine: string,
    request: IncidentListRequest,
    reads: IncidentListReads,
    now: () => Date,
  ): Promise<IncidentListModel> {
    const asOf = now()
    const { definitionId, after } = request
    const [page, definitions] = await Promise.all([
      IncidentList.page(reads, definitionId, after),
      IncidentList.readsProcesses(request) ? reads.listDefinitions() : undefined,
    ])
    return IncidentList.of({ engine, asOf, definitionId, page, definitions })
  }

  static readsProcesses({ definitionId, after }: IncidentListRequest): boolean {
    return definitionId === undefined && after === undefined
  }

  static page(
    reads: IncidentPageReads,
    definitionId: DefinitionId | undefined,
    after?: PageCursor,
  ): Promise<Page<Incident>> {
    return reads.searchIncidents(definitionId === undefined ? {} : { definitionId }, {
      limit: IncidentList.PAGE_SIZE,
      ...(after === undefined ? {} : { after }),
    })
  }

  static of(facts: IncidentListFacts): IncidentListModel {
    const processes =
      facts.definitions === undefined ? undefined : IncidentList.processesOf(facts.definitions)
    return {
      engine: facts.engine,
      asOf: facts.asOf,
      definitionId: facts.definitionId,
      processes,
      totals: processes === undefined ? undefined : IncidentList.totalsOf(processes),
      rows: facts.page.items,
      next: facts.page.next,
      part: facts.page.part === true,
    }
  }

  private static processesOf(definitions: readonly DefinitionSummary[]): DefinitionSummary[] {
    return definitions
      .filter(({ incidents }) => incidents > 0)
      .sort(
        (left, right) =>
          right.incidents - left.incidents ||
          ProcessOrder.compare(IncidentList.rankOf(left), IncidentList.rankOf(right)),
      )
  }

  private static totalsOf(processes: readonly DefinitionSummary[]): IncidentTotalsModel {
    return {
      processes: processes.length,
      incidents: processes.reduce((total, { incidents }) => total + incidents, 0),
      incidentsAtLeast: processes.some(({ incidentsAtLeast }) => incidentsAtLeast === true),
    }
  }

  private static rankOf({ latest, running, withIncident }: DefinitionSummary): ProcessRank {
    const { bpmnProcessId, tenantId, name } = latest
    return { bpmnProcessId, tenantId, name, running, withIncident }
  }
}
