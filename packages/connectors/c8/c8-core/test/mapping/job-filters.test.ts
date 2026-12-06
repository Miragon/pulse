import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { JobFilters } from "../../src/mapping/job-filters.js"

const OPEN = { endTime: { $exists: false }, state: { $neq: "ERROR_THROWN" } }

describe("the cluster's filter of the jobs", () => {
  test("asks for the open jobs alone: no end time, and not an error thrown", () => {
    expect(JobFilters.of({})).toStrictEqual(OPEN)
  })

  test("asks for the jobs without retries as open ones at 0 retries or below", () => {
    expect(JobFilters.of({ withoutRetries: true })).toStrictEqual({
      ...OPEN,
      retries: { $lte: 0 },
    })
  })

  test("asks for a process in a tenant, a version, an instance and an element by the cluster's fields", () => {
    const query = JobFilters.of({
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: TenantId("north"),
      definitionId: DefinitionId("100"),
      instanceId: InstanceId("200"),
      elementId: ElementId("Charge"),
      withoutRetries: true,
    })

    expect(query).toStrictEqual({
      ...OPEN,
      processDefinitionId: "order",
      processDefinitionKey: "100",
      processInstanceKey: "200",
      elementId: "Charge",
      tenantId: "north",
      retries: { $lte: 0 },
    })
  })

  test("asks for the default tenant where a process is in none", () => {
    expect(JobFilters.of({ bpmnProcessId: BpmnProcessId("order"), tenantId: null })).toStrictEqual({
      ...OPEN,
      processDefinitionId: "order",
      tenantId: "<default>",
    })
  })

  test("asks for the jobs that name no element by an element that does not exist", () => {
    expect(JobFilters.of({ definitionId: DefinitionId("100"), elementId: null })).toStrictEqual({
      ...OPEN,
      processDefinitionKey: "100",
      elementId: { $exists: false },
    })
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
  ])("asks nothing for %s by a key no job can have", (_name, filter) => {
    expect(JobFilters.of(filter)).toBeUndefined()
  })
})
