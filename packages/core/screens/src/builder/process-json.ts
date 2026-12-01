import type { DiagramBadge } from "@miragon/pulse-board/builder"
import type { InstanceSummary, VersionSummary } from "@miragon/pulse-engine-core"
import type {
  EngineInstanceListData,
  EngineInstanceRowData,
  InstanceListData,
  InstanceRowData,
  ProcessInstanceListData,
} from "../format/instance-list-data.js"
import type {
  ElementBadgeData,
  ProcessNoticeData,
  ProcessScreenData,
  VersionData,
} from "../format/process-screen-data.js"
import { DefinitionJson } from "./definition-json.js"
import { InstanceJson } from "./instance-json.js"
import type {
  EngineInstanceListModel,
  InstanceListModel,
  ProcessInstanceListModel,
} from "./instance-list-model.js"
import type { ProcessNoticeModel, ProcessScreenModel } from "./process-screen-model.js"
import { Fields } from "./present.js"

export class ProcessJson {
  static of(model: ProcessScreenModel): ProcessScreenData {
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      bpmnProcessId: model.bpmnProcessId,
      ...Fields.tenant(model.tenantId),
      selected: model.selected === undefined ? null : DefinitionJson.of(model.selected.definition),
      versions: model.versions.map((version) => ProcessJson.version(version)),
      badges: model.badges.map((badge) => ProcessJson.badge(badge)),
      calls: InstanceJson.calls(model.calls),
      notices: model.notices.map((notice) => ProcessJson.notice(notice)),
      unread: [...model.unread],
    }
  }

  static list(model: InstanceListModel): InstanceListData {
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      definitionId: model.definitionId,
      rows: model.rows.map((row) => ProcessJson.row(row, model.called?.has(row.id) === true)),
      ...ProcessJson.listed(model),
    }
  }

  static processList(model: ProcessInstanceListModel): ProcessInstanceListData {
    const { bpmnProcessId, tenantId } = model.process
    return {
      ...ProcessJson.engineList(model),
      process: { bpmnProcessId, ...Fields.tenant(tenantId) },
    }
  }

  static engineList(model: EngineInstanceListModel): EngineInstanceListData {
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      rows: model.rows.map((row) => ProcessJson.engineRow(row, model.called?.has(row.id) === true)),
      ...ProcessJson.listed(model),
    }
  }

  private static version({ definition, running, withIncident }: VersionSummary): VersionData {
    return { definition: DefinitionJson.of(definition), running, withIncident }
  }

  private static badge(badge: DiagramBadge): ElementBadgeData {
    const { elementId, active, incidents, incidentsInCalledInstances, ownIncidentsAtLeast } = badge
    if (badge.undivided === undefined) {
      return { elementId, running: active, incidents, incidentsInCalledInstances }
    }
    return {
      elementId,
      running: active,
      incidents,
      incidentsInCalledInstances: null,
      undivided: true,
      ...(ownIncidentsAtLeast === undefined ? {} : { ownIncidentsAtLeast }),
    }
  }

  private static notice({
    code,
    running,
    withIncident,
    show,
  }: ProcessNoticeModel): ProcessNoticeData {
    return { code, running, withIncident, show: DefinitionJson.of(show) }
  }

  private static listed(
    model: EngineInstanceListModel,
  ): Pick<InstanceListData, "next" | "part" | "counts" | "refusedVariableConditions"> {
    return {
      next: model.next ?? null,
      ...(model.part ? { part: true as const } : {}),
      counts: model.counts === undefined ? null : { ...model.counts },
      refusedVariableConditions: [...model.refusedVariableConditions],
    }
  }

  private static row(instance: InstanceSummary, called: boolean): InstanceRowData {
    const { id, state, hasIncident, businessKey, startedAt } = instance
    return {
      id,
      state,
      hasIncident,
      ...Fields.present({ businessKey, startedAt }),
      ...(called ? { called: true as const } : {}),
    }
  }

  private static engineRow(instance: InstanceSummary, called: boolean): EngineInstanceRowData {
    const { definition } = instance
    const { id, ...rest } = ProcessJson.row(instance, called)
    return { id, definition: DefinitionJson.of(definition), ...rest }
  }
}
