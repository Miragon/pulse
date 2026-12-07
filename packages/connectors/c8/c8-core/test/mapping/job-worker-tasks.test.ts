import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { JobWorkerTasks } from "../../src/mapping/job-worker-tasks.js"
import { TaskFilters } from "../../src/mapping/task-filters.js"

const JOB_WORKER_TASKS = {
  endTime: { $exists: false },
  state: { $neq: "ERROR_THROWN" },
  type: "io.camunda.zeebe:userTask",
  kind: "BPMN_ELEMENT",
}

describe("a cluster's job-worker user tasks", () => {
  test("are its open jobs of the user task type that an element runs", () => {
    expect(JobWorkerTasks.filterOf({})).toStrictEqual(JOB_WORKER_TASKS)
  })

  test("of a process in a tenant, a version, an instance and an element ask by the user task search's fields", () => {
    const tasks = TaskFilters.of({
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: TenantId("north"),
      definitionId: DefinitionId("100"),
      instanceId: InstanceId("200"),
      elementId: ElementId("Approve"),
    })

    expect(JobWorkerTasks.filterOf(tasks ?? {})).toStrictEqual({
      ...JOB_WORKER_TASKS,
      processDefinitionId: "order",
      processDefinitionKey: "100",
      processInstanceKey: "200",
      elementId: "Approve",
      tenantId: "north",
    })
    const none = TaskFilters.of({ bpmnProcessId: BpmnProcessId("order"), tenantId: null }) ?? {}
    expect(JobWorkerTasks.filterOf(none)).toStrictEqual({
      ...JOB_WORKER_TASKS,
      processDefinitionId: "order",
      tenantId: "<default>",
    })
  })

  test.each([
    ["the user task type that an element runs", "io.camunda.zeebe:userTask", "BPMN_ELEMENT", true],
    ["the user task type of a listener", "io.camunda.zeebe:userTask", "EXECUTION_LISTENER", false],
    ["the user task type without a kind", "io.camunda.zeebe:userTask", undefined, false],
    ["another type that an element runs", "charge-payment", "BPMN_ELEMENT", false],
  ])("hold a job of %s: %s", (_name, type, kind, held) => {
    expect(JobWorkerTasks.holds({ type, ...(kind === undefined ? {} : { kind }) })).toBe(held)
  })

  test.each([
    ["as the engine writes it, minutes alone", "2030-01-31T10:00Z", "2030-01-31T10:00:00.000Z"],
    ["with an offset", "2030-01-31T10:00:30+01:00", "2030-01-31T09:00:30.000Z"],
    [
      "with an offset and a zone",
      "2030-01-31T10:00+01:00[Europe/Berlin]",
      "2030-01-31T09:00:00.000Z",
    ],
  ])("are due at the header's instant, %s", (_name, header, dueAt) => {
    expect(JobWorkerTasks.dueAtOf(header)).toBe(dueAt)
  })

  test.each([
    ["without the header", undefined],
    ["at a header that is no instant", "next Monday"],
    ["at a zone that is not the header's end", "2030-01-31T10:00[Europe/Berlin]Z"],
  ])("are due at no time %s", (_name, header) => {
    expect(JobWorkerTasks.dueAtOf(header)).toBeUndefined()
  })
})
