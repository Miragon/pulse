import type { DefinitionSummary } from "@miragon/pulse-engine-core"
import { CauseScope } from "../format/cause-scope.js"
import { CauseFilters } from "./cause-filters.js"
import type {
  CauseFilter,
  CauseHeadModel,
  CauseIncident,
  CauseReadModel,
} from "./cause-list-model.js"
import { CauseScans } from "./cause-scans.js"

export type CauseHeadCounts = Omit<CauseHeadModel, "moreCauses">

export interface CauseHeadInput {
  readonly definitions: readonly DefinitionSummary[]
  readonly held: readonly CauseIncident[]
  readonly filter: CauseFilter
  readonly read: CauseReadModel
  readonly hourAgo: number
}

type Held = [CauseIncident, ...CauseIncident[]]

interface Counted {
  readonly incidents: number
  readonly incidentsAtLeast: boolean
}

interface HeadPlace {
  readonly process: CauseIncident["definition"]
  readonly summary: DefinitionSummary | undefined
  readonly own: readonly CauseIncident[]
}

export class CauseHeads {
  static of(input: CauseHeadInput): CauseHeadCounts[] {
    const held = CauseHeads.byProcess(input.held)
    const listed = new Map(
      input.definitions.map((summary) => [CauseFilters.processId(summary.latest), summary]),
    )
    if (CauseScope.narrowsPastProcess(input.filter)) {
      const atLeast = !input.read.complete
      return [...held].map(([id, own]) => CauseHeads.read(input, own, listed.get(id), atLeast))
    }
    const counted = input.definitions
      .filter((summary) => CauseFilters.holds(input.filter, summary.latest))
      .map((summary) => CauseHeads.counted(input, summary, held.get(CauseHeads.idOf(summary))))
      .filter((head) => head.incidents > 0)
    const unlisted = [...held]
      .filter(([id]) => !listed.has(id))
      .map(([, own]) => CauseHeads.read(input, own, undefined, true))
    return [...counted, ...unlisted]
  }

  private static byProcess(incidents: readonly CauseIncident[]): Map<string, Held> {
    const held = new Map<string, Held>()
    for (const incident of incidents) {
      const id = CauseFilters.processId(incident.definition)
      const own = held.get(id)
      if (own === undefined) {
        held.set(id, [incident])
      } else {
        own.push(incident)
      }
    }
    return held
  }

  private static counted(
    input: CauseHeadInput,
    summary: DefinitionSummary,
    own: readonly CauseIncident[] = [],
  ): CauseHeadCounts {
    const raised = own.length > summary.incidents
    return CauseHeads.head(
      input,
      { process: summary.latest, summary, own },
      {
        incidents: raised ? own.length : summary.incidents,
        incidentsAtLeast: raised || summary.incidentsAtLeast === true,
      },
    )
  }

  private static read(
    input: CauseHeadInput,
    own: Held,
    summary: DefinitionSummary | undefined,
    incidentsAtLeast: boolean,
  ): CauseHeadCounts {
    const [newest] = own
    return CauseHeads.head(
      input,
      { process: newest.definition, summary, own },
      {
        incidents: own.length,
        incidentsAtLeast,
      },
    )
  }

  private static head(
    input: CauseHeadInput,
    { process, summary, own }: HeadPlace,
    counted: Counted,
  ): CauseHeadCounts {
    return {
      bpmnProcessId: process.bpmnProcessId,
      tenantId: process.tenantId,
      name: summary === undefined ? process.name : summary.latest.name,
      running: summary?.running,
      withIncident: summary?.withIncident,
      ...counted,
      unlisted: summary === undefined,
      read: own.length,
      lastHour: own.filter((incident) => CauseScans.within(incident, input.hourAgo)).length,
    }
  }

  private static idOf(summary: DefinitionSummary): string {
    return CauseFilters.processId(summary.latest)
  }
}
