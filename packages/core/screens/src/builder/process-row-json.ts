import type { DefinitionSummary } from "@miragon/pulse-engine-core"
import type { ProcessRowData } from "../format/engine-screen-data.js"
import { Fields } from "./present.js"

export class ProcessRowJson {
  static of(summary: DefinitionSummary): ProcessRowData {
    const { latest, running, withIncident, incidents, incidentsAtLeast } = summary
    return {
      bpmnProcessId: latest.bpmnProcessId,
      ...Fields.tenant(latest.tenantId),
      ...(latest.name === undefined ? {} : { name: latest.name }),
      latestVersion: latest.version,
      running,
      withIncident,
      incidents,
      ...(incidentsAtLeast === true ? { incidentsAtLeast } : {}),
    }
  }
}
