import type {
  EngineScreenData,
  EngineTotalsData,
  ProcessRowData,
} from "../format/engine-screen-data.js"

export type ProcessFigure = readonly [string, number, number, number, number, boolean]

export interface EngineFiguresData {
  readonly processes: readonly ProcessFigure[]
  readonly totals: EngineTotalsData
}

export class EngineFigures {
  static of(data: EngineScreenData): EngineFiguresData {
    return { processes: data.processes.map((row) => EngineFigures.row(row)), totals: data.totals }
  }

  static row({
    bpmnProcessId,
    latestVersion,
    running,
    withIncident,
    incidents,
    incidentsAtLeast,
  }: ProcessRowData): ProcessFigure {
    return [
      bpmnProcessId,
      latestVersion,
      running,
      withIncident,
      incidents,
      incidentsAtLeast === true,
    ]
  }
}
