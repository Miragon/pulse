import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type ElementStatistics,
  IsoTimestamp,
  type OpenTask,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  TaskId,
  TenantId,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import { vi } from "vitest"
import { worldRuntime } from "./status-rows.js"

export const ORDER = "pulse-order"

export const CAMUNDA_REVIEW =
  '<bpmn:process id="pulse-order"><bpmn:userTask id="review"><bpmn:extensionElements>' +
  '<zeebe:userTask/></bpmn:extensionElements></bpmn:userTask><bpmn:serviceTask id="charge"/>' +
  "</bpmn:process>"

export const JOB_WORKER_REVIEW =
  '<bpmn:process id="pulse-order"><bpmn:userTask id="review"/><bpmn:serviceTask id="charge"/>' +
  "</bpmn:process>"

export const NO_USER_TASK =
  '<bpmn:process id="pulse-order"><bpmn:serviceTask id="charge"/></bpmn:process>'

export const UNREADABLE = `${CAMUNDA_REVIEW}${" ".repeat(4 * 1024 * 1024)}`

export interface VersionShape {
  readonly tenantId?: string
  readonly version?: number
  readonly running?: number
  readonly withIncident?: number
  readonly incidents?: number
}

export function version(id: string, shape: VersionShape = {}): VersionSummary {
  return {
    definition: {
      id: DefinitionId(id),
      bpmnProcessId: BpmnProcessId(ORDER),
      tenantId: shape.tenantId === undefined ? null : TenantId(shape.tenantId),
      version: shape.version ?? 1,
    },
    running: shape.running ?? 0,
    withIncident: shape.withIncident ?? 0,
    incidents: shape.incidents ?? 0,
  }
}

export function statistic(elementId: string, active: number, incidents = 0): ElementStatistics {
  return { elementId: ElementId(elementId), active, incidents, incidentsInCalledInstances: 0 }
}

export function filterIn(tenantId: string | null): TaskFilter {
  return {
    bpmnProcessId: BpmnProcessId(ORDER),
    tenantId: tenantId === null ? null : TenantId(tenantId),
  }
}

const LISTED: OpenTask = {
  id: TaskId("2251799813685999"),
  createdAt: IsoTimestamp("2026-11-30T11:00:00.000Z"),
}

export interface GuardAnswers {
  readonly count?: TaskCount | ((filter: TaskFilter) => TaskCount)
  readonly listed?: boolean
  readonly statistics?: Readonly<Record<string, readonly ElementStatistics[]>>
  readonly versions?: readonly VersionSummary[]
  readonly diagram?: () => Promise<string | undefined>
}

export function guardRuntime(answers: GuardAnswers = {}) {
  const { count = { count: 0 }, statistics = {}, versions = [] } = answers
  const countOpenTasks = vi.fn<ProcessRuntime["countOpenTasks"]>((filter) =>
    Promise.resolve(typeof count === "function" ? count(filter) : count),
  )
  const searchOpenTasks = vi.fn<ProcessRuntime["searchOpenTasks"]>(() =>
    Promise.resolve({ items: answers.listed === true ? [LISTED] : [] }),
  )
  const getElementStatistics = vi.fn<ProcessRuntime["getElementStatistics"]>((id) =>
    Promise.resolve(statistics[id] ?? []),
  )
  const listVersions = vi.fn<ProcessRuntime["listVersions"]>((_process, tenantId) =>
    Promise.resolve(versions.filter(({ definition }) => definition.tenantId === tenantId)),
  )
  const getDiagramXml = vi.fn<ProcessRuntime["getDiagramXml"]>(
    answers.diagram ?? (() => Promise.resolve(CAMUNDA_REVIEW)),
  )
  const runtime = worldRuntime({
    countOpenTasks,
    searchOpenTasks,
    getElementStatistics,
    listVersions,
    getDiagramXml,
  })
  return {
    runtime,
    countOpenTasks,
    searchOpenTasks,
    getElementStatistics,
    listVersions,
    getDiagramXml,
  }
}
