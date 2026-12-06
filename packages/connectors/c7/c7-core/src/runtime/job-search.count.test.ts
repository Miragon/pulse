/**
 * The count of a process or a version: its timers by the engine's count and its message jobs
 * walked by id, a lower bound once they pass 5,000; every other scope counts by the engine alone.
 */

import { BpmnProcessId, DefinitionId, ElementId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import {
  type FakeJob,
  jobPort,
  jobSearchOver,
  ORDER_1,
  walkJobs,
} from "../testing/job-search.test-support.js"

const order = { processDefinitionId: ORDER_1.id, processDefinitionKey: ORDER_1.key }

/** `count` message jobs of order@1, each in an instance of its own. */
function messages(count: number, fields: Partial<FakeJob> = {}): FakeJob[] {
  return Array.from({ length: count }, (_, index) => ({
    ...order,
    id: `m-${String(index).padStart(5, "0")}`,
    retries: 3,
    processInstanceId: `p-${index}`,
    at: "Activity_Charge",
    ...fields,
  }))
}

const TIMERS: FakeJob[] = ["t-1", "t-2"].map((id) => ({
  ...order,
  id,
  retries: 3,
  processInstanceId: "p-timer",
  at: "Timer_Wait",
  definitionType: "timer-intermediate-transition",
}))

const PROCESS = { bpmnProcessId: BpmnProcessId(ORDER_1.key) }

describe("JobSearch.count of a process or a version", () => {
  it.each([
    [5000, { count: 5002 }],
    [5001, { count: 5002, atLeast: true }],
  ] as const)("with %i message jobs counts %o", async (found, count) => {
    const port = jobPort([...messages(found), ...TIMERS])

    expect(await jobSearchOver(port).count(PROCESS)).toEqual(count)
    const walked = port.calls.filter(({ input }) => input.query.messages === "true")
    // 500 a request, then one row more, which tells whether more than 5,000 exist
    expect(walked.map(({ input }) => input.query.maxResults)).toEqual([
      ...Array<string>(10).fill("500"),
      "1",
    ])
  })

  it("walks a version's message jobs in its tenant, its count as its pages", async () => {
    const jobs = [
      ...messages(3, { tenantId: "t1" }),
      ...messages(2, { tenantId: "t2", id: "m-t2" }),
      ...TIMERS.map((timer) => ({ ...timer, tenantId: "t1" })),
    ]
    const port = jobPort(jobs)
    const search = jobSearchOver(port)
    const filter = { definitionId: DefinitionId(ORDER_1.id), tenantId: TenantId("t1") }

    const walk = await walkJobs(search, filter, 2)

    expect(await search.count(filter)).toEqual({ count: walk.items.length })
    expect(walk.items).toHaveLength(5)
    const walked = port.calls.find(({ input }) => input.query.messages === "true")
    expect(walked?.input.query).toMatchObject({ processDefinitionId: ORDER_1.id, tenantIdIn: "t1" })
  })

  it("counts an element by the engine alone, less its timer start event's jobs", async () => {
    const port = jobPort([...messages(2), ...TIMERS])
    const filter = { ...PROCESS, elementId: ElementId("Activity_Charge") }

    expect(await jobSearchOver(port).count(filter)).toEqual({ count: 2 })
    expect(port.calls.map(({ operationId }) => operationId)).toEqual([
      "getJobsCount",
      "getJobsCount",
      "getJobDefinitions",
    ])
  })
})
