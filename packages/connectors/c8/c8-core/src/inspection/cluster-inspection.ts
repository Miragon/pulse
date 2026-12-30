import type {
  ElementRun,
  InstanceDetail,
  InstanceSummary,
  IsoTimestamp,
  Variable,
} from "@miragon/pulse-engine-core"
import { StateWords } from "../mapping/state-words.js"
import { Present } from "../rest/index.js"
import { type ClusterValueOptions, ClusterValues } from "./cluster-values.js"
import { InspectedChildren } from "./inspected-children.js"
import { InspectedIncidents, type IncidentWords } from "./inspected-incidents.js"
import { InspectedWaits } from "./inspected-waits.js"
import type { ClusterInspectionView, InspectedHead, InspectedStep } from "./inspection-view.js"
import { type MostRows, ShownRows } from "./shown-rows.js"

export interface ClusterInspectionAsk<Trace> extends IncidentWords<Trace> {
  readonly history?: boolean
  readonly variables?: ClusterValueOptions
  readonly most?: MostRows
}

const UNREAD_WAITS = ["waitingAt.activityType", "waitingAt.jobId"] as const
const UNREAD_STEPS = ["timeline.activityType", "timeline.calledProcessInstanceId"] as const

export class ClusterInspection {
  static of<Trace = never>(
    detail: InstanceDetail,
    asked: ClusterInspectionAsk<Trace> = {},
  ): ClusterInspectionView<Trace> {
    const { instance, truncated } = detail
    const shown = new ShownRows(asked.most ?? {})
    const waits = shown.first("waitingAt", detail.waitStates)
    const incidents = shown.first("incidents", InspectedIncidents.byTime(detail.incidents))
    shown.note(
      truncated.waitStates,
      "waitingAt, children: the cluster read part of the tree's waits and called instances",
    )
    shown.note(truncated.incidents, "incidents: the cluster holds more than it handed over")
    const view = {
      ...ClusterInspection.headOf(instance),
      waitingAt: waits.map((wait) => InspectedWaits.of(wait, instance.id)),
      incidents: incidents.map((incident) => InspectedIncidents.of(incident, instance.id, asked)),
      ...(StateWords.runs(instance.state)
        ? { children: InspectedChildren.of(detail.calledInstances) }
        : {}),
      ...(asked.variables === undefined
        ? {}
        : { variables: ClusterInspection.variablesOf(detail, asked.variables, shown) }),
      ...(asked.history === true ? { timeline: ClusterInspection.timelineOf(detail, shown) } : {}),
      unread: ClusterInspection.unreadOf(instance, asked.history === true),
    }
    return shown.notes.length > 0 ? { ...view, truncated: shown.notes } : view
  }

  private static headOf(instance: InstanceSummary): InspectedHead {
    const { definition, parentInstanceId } = instance
    return {
      id: instance.id,
      ...Present.fields({ businessKey: instance.businessKey }),
      definition: {
        key: definition.bpmnProcessId,
        version: definition.version,
        ...Present.fields({ name: definition.name, tenantId: definition.tenantId ?? undefined }),
        id: definition.id,
      },
      state: StateWords.of(instance.state),
      ...Present.fields({
        startTime: instance.startedAt,
        endTime: instance.endedAt,
        durationMs: ClusterInspection.between(instance.startedAt, instance.endedAt),
      }),
      ...(parentInstanceId === undefined ? {} : { parentId: parentInstanceId, rootId: null }),
    }
  }

  private static unreadOf({ parentInstanceId }: InstanceSummary, history: boolean): string[] {
    return [
      ...(parentInstanceId === undefined ? [] : ["rootId"]),
      ...UNREAD_WAITS,
      ...(history ? UNREAD_STEPS : []),
    ]
  }

  private static variablesOf(
    detail: InstanceDetail,
    values: ClusterValueOptions,
    shown: ShownRows,
  ): Readonly<Record<string, unknown>> {
    const own = detail.variables
      .filter(({ scope }) => scope.kind === "instance")
      .sort((left, right) => (left.name < right.name ? -1 : 1))
    const rows = shown.first("variables", own)
    shown.note(detail.truncated.variables, "variables: the cluster read part of them")
    return Object.fromEntries(
      rows.map((variable) => [variable.name, ClusterInspection.valueOf(variable, values)]),
    )
  }

  private static valueOf(variable: Variable, values: ClusterValueOptions): unknown {
    const read = ClusterValues.of(variable, values)
    return read.truncated === true || read.valueJson !== undefined ? read : read.value
  }

  private static timelineOf(detail: InstanceDetail, shown: ShownRows): InspectedStep[] {
    const steps = shown.newest("timeline", detail.path)
    shown.note(detail.truncated.path, "timeline: the cluster read the newest steps of the path")
    return steps.map((step) => ClusterInspection.stepOf(step))
  }

  private static stepOf(run: ElementRun): InspectedStep {
    return {
      activityId: run.elementId,
      ...Present.fields({ activityName: run.elementName }),
      activityType: null,
      startTime: run.startedAt,
      ...Present.fields({
        endTime: run.endedAt,
        durationMs: ClusterInspection.between(run.startedAt, run.endedAt),
      }),
      ...(run.canceled ? { canceled: true } : {}),
    }
  }

  private static between(
    start: IsoTimestamp | undefined,
    end: IsoTimestamp | undefined,
  ): number | undefined {
    return start === undefined || end === undefined
      ? undefined
      : Math.max(0, Date.parse(end) - Date.parse(start))
  }
}
