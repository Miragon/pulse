import type { DefinitionId, ElementId, InstanceId } from "../../model/ids.js"
import { PageCursor } from "../../model/ids.js"
import type { IncidentFilter, InstanceFilter, Page, PageRequest } from "../../model/queries.js"
import type {
  DefinitionRef,
  ElementStatistics,
  Incident,
  InstanceSummary,
} from "../../model/read-models.js"
import type { FakeEngineState, FakeInstance } from "./fake-engine-state.js"
import { FakeVariableConditions } from "./fake-variable-conditions.js"
import { FakeWindows } from "./fake-windows.js"

type ProcessScope = Pick<InstanceFilter, "bpmnProcessId" | "definitionId" | "tenantId">

export class FakeQueries {
  constructor(private readonly state: FakeEngineState) {}

  static isRunning(instance: InstanceSummary): boolean {
    return instance.state === "running" || instance.state === "suspended"
  }

  static pageOf<Item>(items: readonly Item[], page: PageRequest): Page<Item> {
    const offset = page.after === undefined ? 0 : Number(page.after)
    const end = offset + page.limit
    const slice = items.slice(offset, end)
    return end < items.length ? { items: slice, next: PageCursor(String(end)) } : { items: slice }
  }

  instances(filter: InstanceFilter): readonly InstanceSummary[] {
    return this.state.instances
      .filter((instance) => this.matchesInstance(instance, filter))
      .map((instance) => instance.summary)
      .filter((summary) => FakeWindows.holdsInstance(summary, filter))
      .sort(
        (left, right) =>
          FakeQueries.byCodePoint(right.startedAt ?? "", left.startedAt ?? "") ||
          FakeQueries.byCodePoint(left.id, right.id),
      )
  }

  incidents(filter: IncidentFilter): readonly Incident[] {
    return this.state.incidents
      .map(({ incident }) => incident)
      .filter((incident) => FakeQueries.matchesIncident(incident, filter))
      .sort((left, right) => FakeQueries.byCodePoint(right.createdAt, left.createdAt))
  }

  descendantsOf(instanceId: InstanceId): FakeInstance[] {
    const children = this.state.instances.filter(
      (instance) => instance.summary.parentInstanceId === instanceId,
    )
    return children.flatMap((child) => [child, ...this.descendantsOf(child.summary.id)])
  }

  elementStatistics(definitionId: DefinitionId): readonly ElementStatistics[] {
    const running = this.state.instances.filter(
      (instance) =>
        instance.summary.definition.id === definitionId && FakeQueries.isRunning(instance.summary),
    )
    const active = this.countBy(running.flatMap((instance) => this.activeWithoutIncident(instance)))
    const incidents = this.countBy(
      this.incidents({ definitionId }).map((incident) => incident.elementId),
    )
    const called = this.countBy(this.calledFromWithIncident(running))
    const elementIds = new Set([...active.keys(), ...incidents.keys(), ...called.keys()])
    return [...elementIds].map((elementId) => ({
      elementId,
      active: active.get(elementId) ?? 0,
      incidents: incidents.get(elementId) ?? 0,
      incidentsInCalledInstances: called.get(elementId) ?? 0,
    }))
  }

  private static byCodePoint(left: string, right: string): number {
    if (left === right) {
      return 0
    }
    return left < right ? -1 : 1
  }

  private static matchesProcess(ref: DefinitionRef, filter: ProcessScope): boolean {
    const { bpmnProcessId, definitionId, tenantId } = filter
    const processMatches = bpmnProcessId === undefined || ref.bpmnProcessId === bpmnProcessId
    const definitionMatches = definitionId === undefined || ref.id === definitionId
    const tenantMatches = tenantId === undefined || ref.tenantId === tenantId
    return processMatches && definitionMatches && tenantMatches
  }

  private static matchesIncident(incident: Incident, filter: IncidentFilter): boolean {
    return (
      FakeQueries.matchesProcess(incident.definition, filter) &&
      (filter.instanceId === undefined || incident.instanceId === filter.instanceId) &&
      (filter.elementId === undefined || incident.elementId === filter.elementId) &&
      (filter.type === undefined || incident.type === filter.type) &&
      FakeWindows.holdsIncident(incident, filter)
    )
  }

  private matchesLifecycle(summary: InstanceSummary, filter: InstanceFilter): boolean {
    if (filter.lifecycle === undefined) {
      return true
    }
    return filter.lifecycle === "running"
      ? FakeQueries.isRunning(summary)
      : !FakeQueries.isRunning(summary)
  }

  private matchesInstance(instance: FakeInstance, filter: InstanceFilter): boolean {
    const { summary } = instance
    return (
      FakeQueries.matchesProcess(summary.definition, filter) &&
      this.matchesLifecycle(summary, filter) &&
      (filter.withIncident === undefined || summary.hasIncident === filter.withIncident) &&
      (filter.businessKey === undefined || summary.businessKey === filter.businessKey) &&
      (filter.activeElementId === undefined ||
        instance.activeElementIds.includes(filter.activeElementId)) &&
      this.matchesIds(summary, filter) &&
      FakeVariableConditions.allHold(instance.variables, filter.variables)
    )
  }

  private matchesIds(summary: InstanceSummary, filter: InstanceFilter): boolean {
    return filter.instanceIds === undefined || filter.instanceIds.includes(summary.id)
  }

  private countBy(elementIds: readonly ElementId[]): Map<ElementId, number> {
    const counts = new Map<ElementId, number>()
    for (const elementId of elementIds) {
      counts.set(elementId, (counts.get(elementId) ?? 0) + 1)
    }
    return counts
  }

  private activeWithoutIncident(instance: FakeInstance): ElementId[] {
    const failing = new Set(
      this.state.incidents
        .filter(({ incident }) => incident.instanceId === instance.summary.id)
        .map(({ incident }) => incident.elementId),
    )
    return instance.activeElementIds.filter((elementId) => !failing.has(elementId))
  }

  private calledFromWithIncident(running: readonly FakeInstance[]): ElementId[] {
    return running.flatMap((parent) =>
      this.state.instances
        .filter((child) => child.summary.parentInstanceId === parent.summary.id)
        .flatMap((child) =>
          child.summary.hasIncident && child.calledFromElementId !== undefined
            ? [child.calledFromElementId]
            : [],
        ),
    )
  }
}
