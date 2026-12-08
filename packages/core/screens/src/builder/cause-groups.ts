import { IncidentCauses } from "@miragon/pulse-engine-core"
import { CauseOrder, type CauseRank } from "../format/cause-order.js"
import { CauseScope } from "../format/cause-scope.js"
import { CauseFilters } from "./cause-filters.js"
import type { CauseHeadCounts } from "./cause-heads.js"
import type {
  CauseFilter,
  CauseGroupModel,
  CauseHeadModel,
  CauseIncident,
} from "./cause-list-model.js"
import { CauseScans } from "./cause-scans.js"

type Members = [CauseIncident, ...CauseIncident[]]

export interface PlacedCauses {
  readonly heads: readonly CauseHeadModel[]
  readonly groups: readonly CauseGroupModel[]
}

export class CauseGroups {
  static of(held: readonly CauseIncident[], hourAgo: number): CauseGroupModel[] {
    const groups = new Map<string, Members>()
    for (const incident of held) {
      const id = CauseGroups.idOf(incident)
      const members = groups.get(id)
      if (members === undefined) {
        groups.set(id, [incident])
      } else {
        members.push(incident)
      }
    }
    return [...groups.values()].map((members) => CauseGroups.groupOf(members, hourAgo))
  }

  static placed(
    heads: readonly CauseHeadCounts[],
    groups: readonly CauseGroupModel[],
    filter: CauseFilter,
  ): PlacedCauses {
    const shown = CauseOrder.shownBy(CauseScope.namesProcess(filter))
    const text = CauseFilters.namesCause(filter) ? "" : CauseFilters.searched(filter)
    const placed = [...heads]
      .sort((left, right) => CauseOrder.processes(left, right))
      .map((head) => {
        const own = groups
          .filter((group) => CauseGroups.belongs(head, group, text))
          .sort((left, right) =>
            CauseOrder.causes(CauseGroups.rankOf(left), CauseGroups.rankOf(right)),
          )
        const listed = own.slice(0, shown(own.length))
        return { head: { ...head, moreCauses: own.length - listed.length }, groups: listed }
      })
    return {
      heads: placed.map(({ head }) => head),
      groups: placed.flatMap((place) => place.groups),
    }
  }

  private static groupOf(members: Members, hourAgo: number): CauseGroupModel {
    const [newest] = members
    return {
      cause: IncidentCauses.of(newest),
      newest,
      count: members.length,
      lastHour: members.filter((incident) => CauseScans.within(incident, hourAgo)).length,
    }
  }

  private static belongs(head: CauseHeadCounts, group: CauseGroupModel, text: string): boolean {
    const { definition, elementId, message } = group.newest
    return (
      CauseFilters.processId(definition) === CauseFilters.processId(head) &&
      CauseFilters.finds(text, [head.bpmnProcessId, head.name, head.tenantId, elementId, message])
    )
  }

  private static rankOf({ cause, newest, count, lastHour }: CauseGroupModel): CauseRank {
    return { lastHour, count, newestAt: newest.createdAt, key: cause.key }
  }

  private static idOf(incident: CauseIncident): string {
    const { bpmnProcessId, tenantId } = incident.definition
    return JSON.stringify([bpmnProcessId, tenantId, IncidentCauses.of(incident).key])
  }
}
