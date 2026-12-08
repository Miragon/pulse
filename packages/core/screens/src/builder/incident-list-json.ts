import type { Incident } from "@miragon/pulse-engine-core"
import type { CauseIncidentData } from "../format/cause-list-data.js"
import type {
  IncidentListData,
  IncidentRowData,
  IncidentTotalsData,
} from "../format/incident-list-data.js"
import type { CauseIncident } from "./cause-list-model.js"
import { DefinitionJson } from "./definition-json.js"
import type { IncidentListModel, IncidentTotalsModel } from "./incident-list-model.js"
import { Fields } from "./present.js"
import { ProcessRowJson } from "./process-row-json.js"

export class IncidentListJson {
  static of(model: IncidentListModel): IncidentListData {
    const { definitionId, process, processes, totals } = model
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      ...(definitionId === undefined ? {} : { definitionId }),
      ...(process === undefined
        ? {}
        : {
            process: { bpmnProcessId: process.bpmnProcessId, ...Fields.tenant(process.tenantId) },
          }),
      processes: processes === undefined ? null : processes.map((row) => ProcessRowJson.of(row)),
      totals: totals === undefined ? null : IncidentListJson.totals(totals),
      rows: model.rows.map((incident) => IncidentListJson.row(incident)),
      next: model.next ?? null,
      ...(model.part ? { part: true as const } : {}),
    }
  }

  static row(incident: Incident): IncidentRowData
  static row(incident: CauseIncident): CauseIncidentData
  static row(incident: CauseIncident): CauseIncidentData {
    const { id, instanceId, definition, elementId, type, message, createdAt, retriesLeft, job } =
      incident
    return {
      id,
      instanceId,
      definition: DefinitionJson.of(definition),
      elementId,
      type,
      message,
      createdAt,
      ...Fields.present({ retriesLeft }),
      ...(job === undefined ? {} : { job: { id: job.id, ...Fields.present({ type: job.type }) } }),
    }
  }

  private static totals({
    processes,
    incidents,
    incidentsAtLeast,
  }: IncidentTotalsModel): IncidentTotalsData {
    return { processes, incidents, ...(incidentsAtLeast ? { incidentsAtLeast } : {}) }
  }
}
