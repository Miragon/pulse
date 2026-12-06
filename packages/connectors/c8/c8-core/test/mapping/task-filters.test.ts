import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { TaskFilters } from "../../src/mapping/task-filters.js"

describe("the cluster's filter of the open user tasks", () => {
  test("narrows nothing without a scope", () => {
    expect(TaskFilters.of({})).toStrictEqual({})
  })

  test("asks for a process in a tenant, a version, an instance and an element by the fields 8.9 matches exactly", () => {
    const query = TaskFilters.of({
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: TenantId("north"),
      definitionId: DefinitionId("100"),
      instanceId: InstanceId("200"),
      elementId: ElementId("Review"),
    })

    expect(query).toStrictEqual({
      processDefinitionId: "order",
      processDefinitionKey: "100",
      processInstanceKey: "200",
      elementId: "Review",
      tenantId: "north",
    })
  })

  test("asks for the default tenant where a process is in none", () => {
    expect(TaskFilters.of({ bpmnProcessId: BpmnProcessId("order"), tenantId: null })).toStrictEqual(
      { processDefinitionId: "order", tenantId: "<default>" },
    )
  })

  test.each([
    ["a version", { definitionId: DefinitionId("order:1") }],
    ["an instance", { instanceId: InstanceId("x") }],
    [
      "an instance beside a version",
      { definitionId: DefinitionId("100"), instanceId: InstanceId("x") },
    ],
    [
      "a version beside an instance",
      { definitionId: DefinitionId("x"), instanceId: InstanceId("200") },
    ],
  ])("asks nothing for %s by a key no task can have", (_name, filter) => {
    expect(TaskFilters.of(filter)).toBeUndefined()
  })
})
