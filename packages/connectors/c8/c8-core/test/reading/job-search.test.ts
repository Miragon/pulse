import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { JobSearch } from "../../src/reading/job-search.js"
import { clientWith, type RestRoute, type SearchBody } from "../support/fake-transport.js"
import { type JobRow, jobRow, jobSearchOver } from "../support/job-cluster.js"
import { definition, ENDED_AT } from "../support/rows.js"

const JOBS = "POST /jobs/search"
const ORDER = { route: "GET /process-definitions/100", answer: definition("100", "order", 2) }
const OPEN = { endTime: { $exists: false }, state: { $neq: "ERROR_THROWN" } }

const WORLD: readonly JobRow[] = [
  jobRow("11", { state: "CREATED", retries: 3 }),
  jobRow("12", { state: "FAILED", retries: 0, errorMessage: "Card expired" }),
  jobRow("13", { state: "CANCELED", retries: 0, endTime: ENDED_AT }),
  jobRow("14", { state: "COMPLETED", retries: 3, endTime: ENDED_AT }),
  jobRow("15", { state: "ERROR_THROWN", retries: 3, errorMessage: "no stock" }),
  jobRow("16", { state: "FAILED", retries: 1, hasFailedWithRetriesLeft: true }),
  jobRow("17", { state: "FAILED", retries: -1, errorMessage: "gave up" }),
  jobRow("9", { state: "MIGRATED", retries: 0 }),
]

function searchOver(rows: readonly JobRow[], definitions: readonly RestRoute[] = [ORDER]) {
  const { camunda, client } = clientWith([
    { route: JOBS, answer: jobSearchOver(rows) },
    ...definitions,
  ])
  const bodies = () => camunda.bodiesOf(JOBS) as SearchBody[]
  return { camunda, bodies, jobs: new JobSearch(client, new DefinitionRefsCache(client)) }
}

const idsOf = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)

describe("the jobs of a cluster", () => {
  test("are its open ones, the fewest retries first, then by key: an ended row and an error thrown left out", async () => {
    const { jobs, bodies } = searchOver(WORLD)

    const found = await jobs.search({}, { limit: 10 })

    expect(idsOf(found.items)).toEqual(["17", "9", "12", "16", "11"])
    expect(found.items.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0, 0, 1, 3])
    expect(found.next).toBeUndefined()
    expect(bodies().map(({ filter, sort }) => ({ filter, sort }))).toStrictEqual([
      {
        filter: OPEN,
        sort: [
          { field: "retries", order: "ASC" },
          { field: "jobKey", order: "ASC" },
        ],
      },
    ])
  })

  test("without retries are the open ones at 0 or below: never one failed with retries left, never a canceled row at 0", async () => {
    const { jobs } = searchOver(WORLD)

    const found = await jobs.search({ withoutRetries: true }, { limit: 10 })

    expect(idsOf(found.items)).toEqual(["17", "9", "12"])
    expect(await jobs.count({ withoutRetries: true })).toStrictEqual({ count: 3 })
    expect(await jobs.count({})).toStrictEqual({ count: 5 })
  })

  test("name their instance, version, element and message", async () => {
    const { jobs } = searchOver(WORLD)

    const [job] = (await jobs.search({ withoutRetries: true }, { limit: 1 })).items

    expect(job).toMatchObject({
      id: "17",
      instanceId: "200",
      definition: { id: "100", bpmnProcessId: "order", version: 2, tenantId: null },
      elementId: "Charge",
      retriesLeft: 0,
      message: "gave up",
    })
  })

  test("of a process in a tenant, a version, an element and an instance are those alone", async () => {
    const rows = [
      jobRow("1", { retries: 0 }),
      jobRow("2", { retries: 0, tenantId: "north", processDefinitionKey: "101" }),
      jobRow("3", { retries: 0, elementId: "Ship" }),
      jobRow("4", { retries: 0, processInstanceKey: "201" }),
      jobRow("5", { retries: 0, processDefinitionKey: "102" }),
    ]
    const north = { route: "GET /process-definitions/101", answer: definition("101", "order", 1) }
    const { jobs } = searchOver(rows, [ORDER, north])
    const scope = {
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: null,
      definitionId: DefinitionId("100"),
      elementId: ElementId("Charge"),
      instanceId: InstanceId("200"),
    }

    expect(idsOf((await jobs.search(scope, { limit: 10 })).items)).toEqual(["1"])
    expect(await jobs.count(scope)).toStrictEqual({ count: 1 })
    const inNorth = { bpmnProcessId: BpmnProcessId("order"), tenantId: TenantId("north") }
    expect(idsOf((await jobs.search(inNorth, { limit: 10 })).items)).toEqual(["2"])
  })

  test("of 8.9 that name no element name none, and are found as the jobs without an element", async () => {
    const rows = [jobRow("1", { retries: 0 }), jobRow("2", { retries: 0, elementId: null })]
    const { jobs } = searchOver(rows)

    const found = await jobs.search({ elementId: null }, { limit: 10 })

    expect(idsOf(found.items)).toEqual(["2"])
    expect(found.items[0]).not.toHaveProperty("elementId")
    expect(await jobs.count({ definitionId: DefinitionId("100"), elementId: null })).toStrictEqual({
      count: 1,
    })
  })

  test("are asked for nothing by a key no job can have", async () => {
    const { camunda, client } = clientWith([])
    const jobs = new JobSearch(client, new DefinitionRefsCache(client))

    expect(await jobs.search({ instanceId: InstanceId("x") }, { limit: 10 })).toStrictEqual({
      items: [],
    })
    expect(await jobs.count({ definitionId: DefinitionId("order:1") })).toStrictEqual({ count: 0 })
    expect(camunda.requests).toEqual([])
  })
})
