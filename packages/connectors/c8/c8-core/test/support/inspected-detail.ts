import {
  BpmnProcessId,
  type CalledInstance,
  DefinitionId,
  ElementId,
  type Incident,
  IncidentId,
  type InstanceDetail,
  InstanceId,
  type InstanceState,
  type InstanceSummary,
  IsoTimestamp,
  type Variable,
} from "@miragon/pulse-engine-core"
import { IncidentTexts } from "../../src/mapping/incident-texts.js"

export const ORDER = InstanceId("10")
export const LABEL = InstanceId("11")

const DEFINITION = {
  id: DefinitionId("1"),
  bpmnProcessId: BpmnProcessId("order"),
  tenantId: null,
  version: 3,
}

export const at = (second: number) =>
  IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8, 0, second)).toISOString())

export function detailOf(
  parts: Partial<InstanceDetail> = {},
  head: Partial<InstanceSummary> = {},
): InstanceDetail {
  return {
    instance: {
      id: ORDER,
      definition: DEFINITION,
      state: "running",
      hasIncident: false,
      ...head,
    },
    path: [],
    waitStates: [],
    incidents: [],
    calledInstances: [],
    variables: [],
    truncated: { path: false, incidents: false, waitStates: false, variables: false },
    ...parts,
  }
}

export const bareIncidentOf = (id: string, second: number, message: string): Incident => ({
  id: IncidentId(id),
  instanceId: ORDER,
  definition: DEFINITION,
  elementId: ElementId("charge"),
  type: "JOB_NO_RETRIES",
  message,
  createdAt: at(second),
})

export const incidentOf = (id: string, second: number, message: string): Incident => ({
  ...bareIncidentOf(id, second, message),
  details: IncidentTexts.details(message),
})

export const variableOf = (name: string, valueJson: string, truncated = false): Variable => ({
  name,
  scope: { kind: "instance" },
  valueJson,
  truncated,
})

export const calledOf = (
  id: string,
  parent: string,
  process: string,
  state: InstanceState = "running",
): CalledInstance => ({
  id: InstanceId(id),
  parentInstanceId: InstanceId(parent),
  bpmnProcessId: BpmnProcessId(process),
  tenantId: null,
  state,
})

export const readJson = (text: string) => ({ value: JSON.parse(text) as unknown, changed: false })
