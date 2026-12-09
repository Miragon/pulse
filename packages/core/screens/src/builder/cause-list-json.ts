import { RootCauses, type IncidentCount } from "@miragon/pulse-engine-core"
import type {
  CauseCountData,
  CauseFilterData,
  CauseGroupData,
  CauseListData,
  CauseProcessData,
  CauseRowsData,
  CauseTotalsData,
} from "../format/cause-list-data.js"
import { CauseLists } from "../format/cause-lists.js"
import { IncidentListJson } from "./incident-list-json.js"
import type {
  CauseFilter,
  CauseGroupModel,
  CauseHeadModel,
  CauseListModel,
  CauseReadModel,
  CauseRowsModel,
  CauseTotalsModel,
} from "./cause-list-model.js"
import { Fields } from "./present.js"

export class CauseListJson {
  static of(model: CauseListModel): CauseListData {
    const { read, list, cause } = model
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      filter: CauseListJson.filter(model.filter),
      read: {
        limit: read.limit,
        incidents: read.incidents,
        complete: read.complete,
        olderBefore: read.olderBefore ?? null,
      },
      totals: list === undefined ? null : CauseListJson.totals(list.totals, read),
      processes:
        list === undefined ? null : list.heads.map((head) => CauseListJson.head(head, read)),
      groups:
        list === undefined ? null : list.groups.map((group) => CauseListJson.group(group, read)),
      types: list === undefined ? null : [...list.types],
      ...(cause === undefined ? {} : { cause: CauseListJson.rows(cause) }),
      ...(model.unread.length === 0 ? {} : { unread: [...model.unread] }),
    }
  }

  private static filter(filter: CauseFilter): CauseFilterData {
    const { bpmnProcessId, tenantId, elementId, type, signature, before, search } = filter
    return Fields.present({ bpmnProcessId, tenantId, elementId, type, signature, before, search })
  }

  private static totals(totals: CauseTotalsModel, read: CauseReadModel): CauseTotalsData {
    const { processes, incidents, incidentsAtLeast, lastHour } = totals
    return {
      processes,
      incidents,
      ...(incidentsAtLeast ? { incidentsAtLeast } : {}),
      lastHour,
      ...(read.lastHourExact ? {} : { lastHourAtLeast: true as const }),
    }
  }

  private static head(head: CauseHeadModel, read: CauseReadModel): CauseProcessData {
    const { bpmnProcessId, tenantId, name, running, withIncident, incidentsAtLeast } = head
    return {
      bpmnProcessId,
      ...Fields.tenant(tenantId),
      ...Fields.present({ name, running, withIncident }),
      incidents: head.incidents,
      ...(incidentsAtLeast ? { incidentsAtLeast } : {}),
      ...(head.unlisted ? { unlisted: true as const } : {}),
      read: head.read,
      lastHour: head.lastHour,
      ...(read.lastHourExact ? {} : { lastHourAtLeast: true as const }),
      moreCauses: head.moreCauses,
    }
  }

  private static group(group: CauseGroupModel, read: CauseReadModel): CauseGroupData {
    const { cause, newest } = group
    const message = newest.message.slice(0, CauseLists.MESSAGE_LENGTH)
    const rootCause = RootCauses.of(newest.message)
    return {
      bpmnProcessId: newest.definition.bpmnProcessId,
      ...Fields.tenant(newest.definition.tenantId),
      elementId: cause.elementId,
      type: cause.type,
      signature: cause.signature,
      key: cause.key,
      message,
      ...(rootCause === undefined || rootCause === CauseListJson.flat(message)
        ? {}
        : { rootCause }),
      count: group.count,
      ...(read.complete ? {} : { countAtLeast: true as const }),
      lastHour: group.lastHour,
      ...(read.lastHourExact ? {} : { lastHourAtLeast: true as const }),
      newest: {
        incidentId: newest.id,
        instanceId: newest.instanceId,
        definitionId: newest.definition.id,
        ...Fields.present({ version: newest.definition.version }),
        createdAt: newest.createdAt,
      },
    }
  }

  private static rows(cause: CauseRowsModel): CauseRowsData {
    const { atElement } = cause
    return {
      ...(atElement === undefined ? {} : { atElement: CauseListJson.count(atElement) }),
      rows: cause.rows.map((incident) => IncidentListJson.row(incident)),
      next: cause.next ?? null,
    }
  }

  private static count(count: IncidentCount | null): CauseCountData | null {
    return count === null
      ? null
      : { count: count.count, ...(count.atLeast === true ? { atLeast: count.atLeast } : {}) }
  }

  private static flat(message: string): string {
    return message.replace(/\s+/g, " ").trim()
  }
}
