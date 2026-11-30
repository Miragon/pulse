import type { IncidentListData } from "../format/incident-list-data.js"

const AS_OF = "2026-11-19T09:00:00.000Z"

const FAILED_AT = "2026-10-21T08:00:02.000Z"

export const WORLD_INCIDENT_LIST: IncidentListData = {
  engine: "conformance",
  asOf: AS_OF,
  processes: [
    {
      bpmnProcessId: "pulse-order",
      name: "Order fulfillment",
      latestVersion: 2,
      running: 3,
      withIncident: 1,
      incidents: 1,
    },
    {
      bpmnProcessId: "pulse-label",
      name: "Print label",
      latestVersion: 1,
      running: 1,
      withIncident: 1,
      incidents: 1,
    },
  ],
  totals: { processes: 2, incidents: 2 },
  rows: [
    {
      id: "incident-of-fake-ORD-1002",
      instanceId: "fake-ORD-1002",
      definition: {
        id: "pulse-order:1",
        bpmnProcessId: "pulse-order",
        version: 1,
        name: "Order fulfillment",
      },
      elementId: "Activity_ChargePayment",
      type: "failedTask",
      message: "Cannot resolve identifier",
      createdAt: FAILED_AT,
      retriesLeft: 0,
      job: { id: "job-of-fake-ORD-1002" },
    },
    {
      id: "incident-of-fake-label-of-DSP-3001",
      instanceId: "fake-label-of-DSP-3001",
      definition: {
        id: "pulse-label:1",
        bpmnProcessId: "pulse-label",
        version: 1,
        name: "Print label",
      },
      elementId: "Activity_RenderLabel",
      type: "failedTask",
      message: "Cannot resolve identifier",
      createdAt: FAILED_AT,
      retriesLeft: 0,
      job: { id: "job-of-fake-label-of-DSP-3001" },
    },
  ],
  next: null,
}
