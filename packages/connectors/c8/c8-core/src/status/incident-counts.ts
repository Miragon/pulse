import {
  type DefinitionSummary,
  type Incident,
  type IncidentCause,
  Verdicts,
} from "@miragon/pulse-engine-core"

export interface ClusterIncidentCounts {
  readonly openRootIncidents: number
  readonly atLeast: boolean
  readonly largestCluster: number
  readonly largestCause?: IncidentCause
}

export class IncidentCounts {
  static of(
    definitions: readonly DefinitionSummary[],
    incidents: readonly Incident[],
    unlisted: number,
  ): ClusterIncidentCounts {
    const largest = Verdicts.largestCause(incidents)
    return {
      openRootIncidents: definitions.reduce((sum, process) => sum + process.incidents, unlisted),
      atLeast: unlisted > 0 || definitions.some((process) => process.incidentsAtLeast === true),
      largestCluster: largest?.count ?? 0,
      ...(largest === undefined ? {} : { largestCause: largest.cause }),
    }
  }
}
