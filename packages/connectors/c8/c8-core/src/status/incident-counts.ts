import {
  type DefinitionSummary,
  type IncidentCause,
  type IncidentCount,
  Verdicts,
} from "@miragon/pulse-engine-core"
import type { ScannedIncident } from "../model/scanned-incidents.js"

export interface ClusterIncidentCounts {
  readonly openRootIncidents: number
  readonly atLeast: boolean
  readonly largestCluster: number
  readonly largestCause?: IncidentCause
}

type Total = Pick<ClusterIncidentCounts, "openRootIncidents" | "atLeast">

export class IncidentCounts {
  static of(
    definitions: readonly DefinitionSummary[],
    incidents: readonly ScannedIncident[],
    unlisted: number,
    openIncidents?: IncidentCount,
  ): ClusterIncidentCounts {
    const largest = Verdicts.largestCause(incidents)
    return {
      ...IncidentCounts.totalOf(definitions, unlisted, openIncidents),
      largestCluster: largest?.count ?? 0,
      ...(largest === undefined ? {} : { largestCause: largest.cause }),
    }
  }

  private static totalOf(
    definitions: readonly DefinitionSummary[],
    unlisted: number,
    openIncidents: IncidentCount | undefined,
  ): Total {
    const summed = definitions.reduce((sum, process) => sum + process.incidents, unlisted)
    if (openIncidents === undefined) {
      return {
        openRootIncidents: summed,
        atLeast: unlisted > 0 || definitions.some((process) => process.incidentsAtLeast === true),
      }
    }
    return {
      openRootIncidents: Math.max(summed, openIncidents.count),
      atLeast: openIncidents.atLeast === true || summed > openIncidents.count,
    }
  }
}
