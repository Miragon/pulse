/**
 * The jobs outside any process instance (a batch's, the history cleanup's, a timer start event's, a
 * signal start event's an asynchronous throw left): an engine-wide read holds them, naming no
 * instance, version or element, and a read that names a process, a version, an element or an
 * instance leaves them out, its count as its pages, though the engine's own count of a process or
 * a version holds the timer start event's job and the signal start event's, which has no job
 * definition and so no element.
 */

import { BpmnProcessId, DefinitionId, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import {
  type FakeJob,
  jobPort,
  jobSearchOver,
  ORDER_1,
  walkJobs,
} from "../testing/job-search.test-support.js"
import type { JobFilter } from "./job-search.js"

const START = "StartEvent_Timer"
const order = { processDefinitionId: ORDER_1.id, processDefinitionKey: ORDER_1.key }

const BATCH: FakeJob = { id: "j-batch", retries: 0, exceptionMessage: "batch failed" }
const CLEANUP: FakeJob = { id: "j-cleanup", retries: 0 }
const TIMER_START: FakeJob = {
  ...order,
  id: "j-start",
  retries: 0,
  at: START,
  failedActivityId: START,
  definitionType: "timer-start-event",
}
/** The job an asynchronous signal throw leaves for a signal start event: no definition, no `at`. */
const SIGNAL_START: FakeJob = {
  ...order,
  id: "j-signal",
  retries: 0,
  failedActivityId: "Activity_Charge",
}
const CHARGE: FakeJob = {
  ...order,
  id: "j-charge",
  retries: 0,
  processInstanceId: "p1",
  at: "Activity_Charge",
  failedActivityId: "Activity_Charge",
}
const WAIT: FakeJob = {
  ...order,
  id: "j-wait",
  retries: 3,
  processInstanceId: "p1",
  at: "Timer_Wait",
  definitionType: "timer-intermediate-transition",
}
const JOBS = [BATCH, CLEANUP, TIMER_START, SIGNAL_START, CHARGE, WAIT]

const ids = (items: readonly { readonly id: string }[]) => items.map(({ id }) => id)
const FIRST_500 = { firstResult: "0", maxResults: "500" }

const SCOPES: readonly (readonly [string, JobFilter])[] = [
  ["a process", { bpmnProcessId: BpmnProcessId(ORDER_1.key) }],
  ["a version", { definitionId: DefinitionId(ORDER_1.id) }],
  ["the timer start event", { elementId: ElementId(START) }],
  ["an instance", { instanceId: InstanceId("p1") }],
]

describe("JobSearch, the jobs outside any process instance", () => {
  it("are held by an engine-wide read, each naming no instance, version or element", async () => {
    const port = jobPort(JOBS)
    const search = jobSearchOver(port)

    const page = await search.search({ withoutRetries: true }, { limit: 10 })

    expect(page.items).toStrictEqual([
      { id: "j-batch", retriesLeft: 0, message: "batch failed" },
      expect.objectContaining({ id: "j-charge", instanceId: "p1", elementId: "Activity_Charge" }),
      { id: "j-cleanup", retriesLeft: 0 },
      { id: "j-signal", retriesLeft: 0 },
      { id: "j-start", retriesLeft: 0 },
    ])
    expect(await search.count({ withoutRetries: true })).toEqual({ count: 5 })
    expect(port.calls.map(({ operationId }) => operationId)).not.toContain("getJobDefinitions")
  })

  it.each(SCOPES)("are left out of %s, its count as its pages", async (_name, filter) => {
    const search = jobSearchOver(jobPort(JOBS))

    for (const scoped of [filter, { ...filter, withoutRetries: true } as const]) {
      const walk = await walkJobs(search, scoped, 1)
      expect(walk.items.every(({ instanceId }) => instanceId !== undefined)).toBe(true)
      expect(await search.count(scoped)).toEqual({ count: walk.items.length })
    }
    const page = await search.search({ ...filter, withoutRetries: true }, { limit: 5 })
    expect(ids(page.items)).toEqual(filter.elementId === undefined ? ["j-charge"] : [])
  })

  it("counts a process's timers less its timer start event's, and walks its messages by id", async () => {
    const port = jobPort(JOBS)
    const filter = { bpmnProcessId: BpmnProcessId(ORDER_1.key), withoutRetries: true } as const

    expect(await jobSearchOver(port).count(filter)).toEqual({ count: 1 })
    const sent = port.calls.map(({ operationId, input }) => [operationId, input.query])
    const scope = { processDefinitionKey: "order", noRetriesLeft: "true" }
    expect(sent).toEqual([
      ["getJobsCount", { ...scope, timers: "true" }],
      [
        "getJobDefinitions",
        expect.objectContaining({ processDefinitionKey: "order", jobType: "timer-start-event" }),
      ],
      ["getJobs", { ...scope, messages: "true", sortBy: "jobId", sortOrder: "asc", ...FIRST_500 }],
      ["getJobs", { ...scope, activityId: START, timers: "true", ...FIRST_500 }],
    ])
    // the engine's own count holds the timer start event's job and the signal start event's
    const engineCount = { pathArgs: [], query: scope }
    expect(await port.json("getJobsCount", engineCount)).toEqual({ count: 3 })
  })

  it("keeps a job of an instance at an element a timer start event holds elsewhere", async () => {
    const reused: FakeJob = { ...WAIT, id: "j-reused", processInstanceId: "p2", at: START }
    const search = jobSearchOver(jobPort([...JOBS, reused]))
    const filter = { bpmnProcessId: BpmnProcessId(ORDER_1.key) }

    const walk = await walkJobs(search, filter, 2)

    expect(ids(walk.items)).toEqual(["j-charge", "j-reused", "j-wait"])
    expect(await search.count(filter)).toEqual({ count: 3 })
  })

  it("reads no job definitions for an instance, which holds no job outside it", async () => {
    const port = jobPort(JOBS)

    await jobSearchOver(port).count({
      bpmnProcessId: BpmnProcessId("order"),
      instanceId: InstanceId("p1"),
    })

    expect(port.calls.map(({ operationId }) => operationId)).toEqual(["getJobsCount"])
  })

  it("fills a page past a job outside any instance", async () => {
    const first: FakeJob = { ...TIMER_START, id: "j-0" }
    const port = jobPort([first, CHARGE, WAIT])

    const page = await jobSearchOver(port).search(
      { bpmnProcessId: BpmnProcessId("order") },
      { limit: 1 },
    )

    expect([ids(page.items), page.next]).toEqual([["j-charge"], "2"])
  })
})
