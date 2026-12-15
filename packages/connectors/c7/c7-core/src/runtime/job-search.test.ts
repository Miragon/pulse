import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakePort } from "../testing/fake-port.js"
import {
  type FakeJob,
  jobPort,
  jobSearchOver,
  ORDER_1,
  walkJobs,
} from "../testing/job-search.test-support.js"
import { DefinitionReader } from "./definition-reader.js"
import { isJobCursor, JobSearch } from "./job-search.js"

const CHARGE = "Activity_Charge"

/** A job of instance `p1` of order@1 at the charge, with `retries` left. */
function job(id: string, retries: number, fields: Partial<FakeJob> = {}): FakeJob {
  return {
    id,
    retries,
    processInstanceId: "p1",
    processDefinitionId: ORDER_1.id,
    processDefinitionKey: ORDER_1.key,
    at: CHARGE,
    ...fields,
  }
}

const ids = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)

describe("JobSearch.search, the order and its pages", () => {
  const jobs = [job("j-1", 3), job("j-2", 0), job("j-3", 0), job("j-4", 1), job("j-10", 0)]

  it("asks for the jobs without retries first and then by id, and pages them by offset", async () => {
    const port = jobPort(jobs)
    const search = jobSearchOver(port)

    const first = await search.search({}, { limit: 2 })
    const second = await search.search({}, { limit: 2, after: PageCursor("2") })

    expect([ids(first.items), first.next]).toEqual([["j-10", "j-2"], "2"])
    expect([ids(second.items), second.next]).toEqual([["j-3", "j-4"], "4"])
    const asked = port.calls.filter((call) => call.operationId === "queryJobs")
    expect(asked.map(({ input }) => input.query)).toEqual([
      { firstResult: "0", maxResults: "4" },
      { firstResult: "2", maxResults: "4" },
    ])
    expect(asked[0]?.input.body).toStrictEqual({
      sorting: [
        { sortBy: "jobRetries", sortOrder: "asc" },
        { sortBy: "jobId", sortOrder: "asc" },
      ],
    })
  })

  it("walks every job once, in order, every page but the last at its limit", async () => {
    const walk = await walkJobs(jobSearchOver(jobPort(jobs)), {}, 2)

    expect(ids(walk.items)).toEqual(["j-10", "j-2", "j-3", "j-4", "j-1"])
    expect(walk.cursors).toEqual(["2", "4"])
  })

  it("fails a cursor of no offset before anything is read", async () => {
    const port = jobPort(jobs)

    await expect(
      jobSearchOver(port).search({}, { limit: 2, after: PageCursor("x") }),
    ).rejects.toThrow(RangeError)
    expect(port.calls).toEqual([])
  })

  it.each(["0", "2", "1755"])("holds %j, a cursor it hands out, with isJobCursor", (cursor) => {
    expect(isJobCursor(cursor)).toBe(true)
  })

  it.each(["", "x", "-1", "2,-", "50:abc", "9007199254740993"])(
    "refuses %j with isJobCursor, which the search fails before it reads",
    async (cursor) => {
      const port = jobPort(jobs)

      expect(isJobCursor(cursor)).toBe(false)
      await expect(
        jobSearchOver(port).search({}, { limit: 2, after: PageCursor(cursor) }),
      ).rejects.toThrow(RangeError)
      expect(port.calls).toEqual([])
    },
  )
})

describe("JobSearch, the filter", () => {
  const jobs = [
    job("j-1", 0, { failedActivityId: CHARGE, exceptionMessage: "boom" }),
    job("j-2", 2),
    job("j-3", 0, { at: `${CHARGE}#multiInstanceBody` }),
    job("j-4", 1, { at: `${CHARGE}#multiInstanceBody` }),
    job("j-5", 0, { at: "Activity_Ship", processInstanceId: "p2" }),
  ]

  it("asks only for the jobs without retries where it says so, and counts them", async () => {
    const port = jobPort(jobs)
    const search = jobSearchOver(port)

    const page = await search.search({ withoutRetries: true }, { limit: 10 })
    const count = await search.count({ withoutRetries: true })
    const all = await search.count({})

    expect([ids(page.items), count, all]).toEqual([
      ["j-1", "j-3", "j-5"],
      { count: 3 },
      { count: 5 },
    ])
    const sent = port.calls.map(({ operationId, input }) => [
      operationId,
      input.body ?? input.query,
    ])
    expect(sent).toContainEqual(["queryJobs", expect.objectContaining({ noRetriesLeft: true })])
    expect(sent).toContainEqual(["getJobsCount", { noRetriesLeft: "true" }])
    expect(sent).toContainEqual(["getJobsCount", {}])
  })

  it("finds the jobs at an element and at its multi-instance body, merged in order", async () => {
    const port = jobPort(jobs)
    const search = jobSearchOver(port)
    const filter = { elementId: ElementId(CHARGE) }

    const first = await search.search(filter, { limit: 3 })
    const second = await search.search(filter, { limit: 3, after: first.next! })

    expect([ids(first.items), first.next, ids(second.items), second.next]).toEqual([
      ["j-1", "j-3", "j-4"],
      "1,-",
      ["j-2"],
      undefined,
    ])
    expect(await search.count(filter)).toEqual({ count: 4 })
    const counted = port.calls.filter(({ operationId }) => operationId === "getJobsCount")
    expect(counted.map(({ input }) => input.query.activityId)).toEqual([
      CHARGE,
      `${CHARGE}#multiInstanceBody`,
    ])
  })

  it.each(["1,-", "-,2", "0,0"])(
    "holds %j, a cursor of an element's two lists, with isJobCursor at the element alone",
    (cursor) => {
      expect(isJobCursor(cursor, { elementId: ElementId(CHARGE) })).toBe(true)
      expect(isJobCursor(cursor)).toBe(false)
    },
  )

  it.each(["2", "1,-,-", "x,-", ""])(
    "refuses %j at an element with isJobCursor, which the search fails before it reads",
    async (cursor) => {
      const port = jobPort(jobs)
      const filter = { elementId: ElementId(CHARGE) }

      expect(isJobCursor(cursor, filter)).toBe(false)
      await expect(
        jobSearchOver(port).search(filter, { limit: 2, after: PageCursor(cursor) }),
      ).rejects.toThrow(RangeError)
      expect(port.calls).toEqual([])
    },
  )

  it("asks for a process, a version and an instance by the engine's names", async () => {
    const port = jobPort(jobs)
    const filter = {
      bpmnProcessId: BpmnProcessId("order"),
      definitionId: DefinitionId(ORDER_1.id),
      instanceId: InstanceId("p2"),
    }

    expect(ids((await jobSearchOver(port).search(filter, { limit: 5 })).items)).toEqual(["j-5"])
    expect(port.calls[0]?.input.body).toMatchObject({
      processDefinitionKey: "order",
      processDefinitionId: ORDER_1.id,
      processInstanceId: "p2",
    })
  })

  it("refuses an id no engine assigns before anything is sent", async () => {
    const port = jobPort(jobs)
    const search = jobSearchOver(port)

    await expect(search.search({ instanceId: InstanceId("p 1") }, { limit: 5 })).rejects.toThrow(
      '"p 1" as an identifier is not accepted',
    )
    await expect(search.count({ bpmnProcessId: BpmnProcessId("a/b") })).rejects.toThrow(
      '"a/b" as an identifier is not accepted',
    )
    expect(port.calls).toEqual([])
  })
})

describe("JobSearch, a tenant", () => {
  const label = { processDefinitionKey: "label", processDefinitionId: "label:1:t" }
  const jobs = [
    job("j-1", 0, { ...label, tenantId: "t1" }),
    job("j-2", 0, { ...label, tenantId: "t2" }),
    job("j-3", 0, label),
  ]

  it.each([
    [TenantId("t1"), { tenantIdIn: ["t1"] }, { tenantIdIn: "t1" }, ["j-1"]],
    [null, { withoutTenantId: true }, { withoutTenantId: "true" }, ["j-3"]],
  ] as const)("%s reads one tenant's runs", async (tenantId, body, query, found) => {
    const port = jobPort(jobs)
    const search = jobSearchOver(port)
    const filter = { bpmnProcessId: BpmnProcessId("label"), tenantId }

    const page = await search.search(filter, { limit: 5 })

    expect([ids(page.items), await search.count(filter)]).toEqual([found, { count: 1 }])
    expect(port.calls[0]?.input.body).toMatchObject(body)
    const counted = port.calls.filter(({ operationId }) =>
      ["getJobsCount", "getJobs"].includes(operationId),
    )
    expect(counted.map(({ input }) => input.query)).toEqual([
      { processDefinitionKey: "label", timers: "true", ...query },
      expect.objectContaining({ processDefinitionKey: "label", messages: "true", ...query }),
    ])
  })

  it("reads every tenant's without one", async () => {
    const page = await jobSearchOver(jobPort(jobs)).search({}, { limit: 5 })

    expect(ids(page.items)).toEqual(["j-1", "j-2", "j-3"])
  })
})

describe("JobSearch, a job as the search lists it", () => {
  it("names its instance, its version, the element it failed at, its message and creation", async () => {
    const jobs = [
      job("j-1", 0, {
        failedActivityId: `${CHARGE}#multiInstanceBody`,
        exceptionMessage: "boom",
        createTime: "2026-10-21T18:44:04.587+0000",
      }),
      job("j-2", 3),
      job("j-3", 1, { processDefinitionId: "order:9:gone" }),
      { id: "j-4", retries: 2, processInstanceId: "p2" },
    ]
    const port = jobPort(jobs)

    const page = await jobSearchOver(port).search({}, { limit: 5 })

    const definition = { id: ORDER_1.id, bpmnProcessId: "order", tenantId: null, version: 1 }
    expect(page.items).toStrictEqual([
      {
        id: "j-1",
        instanceId: "p1",
        definition: { ...definition, name: "Order" },
        elementId: CHARGE,
        retriesLeft: 0,
        message: "boom",
        createdAt: "2026-10-21T18:44:04.587Z",
      },
      { id: "j-3", instanceId: "p1", retriesLeft: 1 },
      { id: "j-4", instanceId: "p2", retriesLeft: 2 },
      { id: "j-2", instanceId: "p1", definition: { ...definition, name: "Order" }, retriesLeft: 3 },
    ])
    const read = port.calls.filter(({ operationId }) => operationId === "getProcessDefinitions")
    expect(read.map(({ input }) => input.query.processDefinitionIdIn)).toEqual([
      `${ORDER_1.id},order:9:gone`,
    ])
  })

  it("fails an answer that is no job list, and a count without its number", async () => {
    const port = fakePort({ queryJobs: () => [{ id: "j-1" }], getJobsCount: () => ({}) })
    const search = new JobSearch(port, new DefinitionReader(port))

    await expect(search.search({}, { limit: 5 })).rejects.toMatchObject({
      failure: "unexpectedResponse",
    })
    await expect(search.count({})).rejects.toMatchObject({ failure: "unexpectedResponse" })
  })
})
