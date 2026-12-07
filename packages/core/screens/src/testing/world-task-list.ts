import type { TaskListData } from "../format/task-list-data.js"

export const WORLD_TASK_LIST: TaskListData = {
  engine: "conformance",
  asOf: "2026-11-19T09:00:00.000Z",
  scope: {},
  totals: { openTasks: 2 },
  rows: [
    {
      id: "task-of-fake-ORD-1001",
      instanceId: "fake-ORD-1001",
      definition: {
        id: "pulse-order:1",
        bpmnProcessId: "pulse-order",
        version: 1,
        name: "Order fulfillment",
      },
      elementId: "Activity_ReviewOrder",
      assignee: "demo",
      createdAt: "2026-10-21T08:00:01.000Z",
      priority: 50,
    },
    {
      id: "task-of-fake-ORD-2001",
      instanceId: "fake-ORD-2001",
      definition: {
        id: "pulse-order:2",
        bpmnProcessId: "pulse-order",
        version: 2,
        name: "Order fulfillment",
      },
      elementId: "Activity_ReviewOrder",
      assignee: "demo",
      createdAt: "2026-10-21T08:00:04.000Z",
      priority: 50,
    },
  ],
  next: null,
}
