import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentFilters } from "../../src/mapping/incident-filters.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { clientWith, page, type RestRoute, searchOf } from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const AFTER = IsoTimestamp("2026-11-05T09:00:00.000Z")
const BEFORE = IsoTimestamp("2026-11-05T11:00:00.000Z")

function searchWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, incidents: new IncidentSearch(client, new DefinitionRefsCache(client)) }
}

describe("the cluster's filter of the incidents", () => {
  test("asks for an element and a type as the cluster's elementId and errorType, after the instance", () => {
    const query = IncidentFilters.of({
      bpmnProcessId: BpmnProcessId("order"),
      definitionId: DefinitionId("100"),
      instanceId: InstanceId("1"),
      elementId: ElementId("Charge"),
      type: "JOB_NO_RETRIES",
      createdAfter: AFTER,
      createdBefore: BEFORE,
      tenantId: TenantId("north"),
    })

    expect(JSON.stringify(query)).toBe(
      JSON.stringify({
        processDefinitionId: "order",
        processDefinitionKey: "100",
        processInstanceKey: "1",
        elementId: "Charge",
        errorType: "JOB_NO_RETRIES",
        creationTime: { $gte: AFTER, $lt: BEFORE },
        tenantId: "north",
      }),
    )
  })

  test("asks as before for a filter without an element or a type", () => {
    expect(
      JSON.stringify(IncidentFilters.of({ bpmnProcessId: BpmnProcessId("order"), tenantId: null })),
    ).toBe(JSON.stringify({ processDefinitionId: "order", tenantId: "<default>" }))
    expect(IncidentFilters.of({})).toEqual({})
  })

  test.each([
    "JOB_NO_RETRIES",
    "UNKNOWN",
    "AD_HOC_SUB_PROCESS_NO_RETRIES",
    "SECRET_RESOLUTION_ERROR",
    "A",
    "A1_",
  ])("sends %s, a word of the cluster's shape, to the cluster", (type) => {
    expect(IncidentFilters.namesAType(type)).toBe(true)
    expect(IncidentFilters.of({ type })).toEqual({ errorType: type })
  })

  test.each([
    "failedJob",
    "job_no_retries",
    "Job_No_Retries",
    "JOB-NO-RETRIES",
    "JOB NO RETRIES",
    " JOB_NO_RETRIES",
    "JOB_NO_RETRIES ",
    "_JOB",
    "1JOB",
    "",
  ])("takes %j for no type of the cluster: no incident has it", (type) => {
    expect(IncidentFilters.namesAType(type)).toBe(false)
    expect(IncidentFilters.of({ type })).toBeUndefined()
  })

  test("takes a version or an instance that is no key for none", () => {
    expect(IncidentFilters.of({ definitionId: DefinitionId("order:1") })).toBeUndefined()
    expect(IncidentFilters.of({ instanceId: InstanceId("x") })).toBeUndefined()
    expect(IncidentFilters.of({ definitionId: DefinitionId("100") })).toEqual({
      processDefinitionKey: "100",
    })
  })
})

describe("the incident search by element and type", () => {
  test("sends the element and the type with the open state and lists what the cluster answers", async () => {
    const { camunda, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page([incident("7")]) },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 1) },
    ])

    const found = await incidents.search(
      { elementId: ElementId("Charge"), type: "JOB_NO_RETRIES" },
      { limit: 10 },
    )

    expect(found.items.map((item) => [item.id, item.elementId, item.type])).toEqual([
      ["7", "Charge", "JOB_NO_RETRIES"],
    ])
    expect(searchOf(camunda.requests[0]?.body ?? "").filter).toEqual({
      elementId: "Charge",
      errorType: "JOB_NO_RETRIES",
      state: "ACTIVE",
    })
  })

  test("lists and counts none of a type of no cluster word, asking nothing", async () => {
    const { camunda, incidents } = searchWith([])

    expect(await incidents.search({ type: "failedJob" }, { limit: 10 })).toEqual({ items: [] })
    expect(await incidents.count({ type: "job_no_retries" })).toEqual({ count: 0 })
    expect(await incidents.count({ instanceId: InstanceId("x") })).toEqual({ count: 0 })
    expect(camunda.requests).toEqual([])
  })
})

describe("the incident count", () => {
  test("is the cluster's total of the open incidents the filter finds, read without a row", async () => {
    const { camunda, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page([], { totalItems: 42 }) },
    ])

    expect(
      await incidents.count({ bpmnProcessId: BpmnProcessId("order"), elementId: ElementId("A") }),
    ).toEqual({ count: 42 })
    expect(searchOf(camunda.requests[0]?.body ?? "")).toMatchObject({
      filter: { processDefinitionId: "order", elementId: "A", state: "ACTIVE" },
      page: { limit: 0 },
    })
  })

  test("is a lower bound where the cluster stops counting", async () => {
    const { incidents } = searchWith([
      {
        route: "POST /incidents/search",
        answer: page([], { totalItems: 10_000, hasMoreTotalItems: true }),
      },
    ])

    expect(await incidents.count({ type: "JOB_NO_RETRIES" })).toEqual({
      count: 10_000,
      atLeast: true,
    })
  })
})
