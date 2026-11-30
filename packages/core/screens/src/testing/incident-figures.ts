import type { IncidentListData, IncidentTotalsData } from "../format/incident-list-data.js"
import { EngineFigures, type ProcessFigure } from "./engine-figures.js"

type IncidentFigure = readonly [string, number, string]

export interface IncidentListFiguresData {
  readonly processes: readonly ProcessFigure[] | null
  readonly totals: IncidentTotalsData | null
  readonly rows: readonly IncidentFigure[]
  readonly more: boolean
}

export class IncidentFigures {
  static of(data: IncidentListData): IncidentListFiguresData {
    return {
      processes: data.processes?.map((row) => EngineFigures.row(row)) ?? null,
      totals: data.totals,
      rows: data.rows
        .map(({ definition, elementId }): IncidentFigure => [
          definition.bpmnProcessId,
          definition.version,
          elementId,
        ])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right), "en")),
      more: data.next !== null,
    }
  }
}
