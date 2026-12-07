import type { JobListData } from "../format/job-list-data.js"

export const WORLD_JOB_LIST: JobListData = {
  engine: "conformance",
  asOf: "2026-11-19T09:00:00.000Z",
  scope: {},
  segment: "withoutRetries",
  counts: { all: 2, withoutRetries: 2 },
  rows: [
    {
      id: "job-of-fake-ORD-1002",
      instanceId: "fake-ORD-1002",
      definition: {
        id: "pulse-order:1",
        bpmnProcessId: "pulse-order",
        version: 1,
        name: "Order fulfillment",
      },
      elementId: "Activity_ChargePayment",
      retriesLeft: 0,
      message: "Cannot resolve identifier",
    },
    {
      id: "job-of-fake-label-of-DSP-3001",
      instanceId: "fake-label-of-DSP-3001",
      definition: {
        id: "pulse-label:1",
        bpmnProcessId: "pulse-label",
        version: 1,
        name: "Print label",
      },
      elementId: "Activity_RenderLabel",
      retriesLeft: 0,
      message: "Cannot resolve identifier",
    },
  ],
  next: null,
}
