import { DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { ProcessTasks } from "../../src/status/process-tasks.js"
import { processOf } from "../support/status-rows.js"
import {
  CAMUNDA_REVIEW,
  filterIn,
  guardRuntime,
  JOB_WORKER_REVIEW,
  NO_USER_TASK,
  ORDER,
  statistic,
  UNREADABLE,
  version,
} from "../support/task-guard.js"

const RUNNING = [version("order-2", { version: 2, running: 1 }), version("order-1")]
const BOTH_RUNNING = [
  version("order-2", { version: 2, running: 1 }),
  version("order-1", { running: 1 }),
]
const IDLE = [version("order-2", { version: 2 }), version("order-1")]
const ONE_ROW = { limit: 1 }

function ask(summaries = RUNNING, xml: string | null = CAMUNDA_REVIEW) {
  return { key: ORDER, summaries, diagram: { id: "order-2", xml }, troubled: [] }
}

describe("a process's open user tasks in a tenant whose versions run", () => {
  test("are the count where the cluster lists one of its tasks, read once a tenant", async () => {
    const reads = guardRuntime({ count: { count: 2 }, listed: true })

    await expect(ProcessTasks.of(reads.runtime, ask())).resolves.toStrictEqual({ count: 2 })
    expect(reads.countOpenTasks.mock.calls).toEqual([[filterIn(null)]])
    expect(reads.searchOpenTasks.mock.calls).toEqual([[filterIn(null), ONE_ROW]])
    expect(reads.getElementStatistics).not.toHaveBeenCalled()
  })

  test("are 0 without a read where the diagram draws no user task and only its version runs", async () => {
    const reads = guardRuntime({ count: { count: 2 }, listed: true })

    await expect(ProcessTasks.of(reads.runtime, ask(RUNNING, NO_USER_TASK))).resolves.toStrictEqual(
      { count: 0 },
    )
    expect(reads.countOpenTasks).not.toHaveBeenCalled()
  })

  test("are the count unsearched where the diagram draws job-worker user tasks alone", async () => {
    const reads = guardRuntime({ count: { count: 1 } })

    await expect(
      ProcessTasks.of(reads.runtime, ask(RUNNING, JOB_WORKER_REVIEW)),
    ).resolves.toStrictEqual({ count: 1 })
    expect(reads.searchOpenTasks).not.toHaveBeenCalled()
  })

  test.each([
    ["a version it does not draw runs", BOTH_RUNNING, NO_USER_TASK],
    ["it is unread", RUNNING, null],
    ["it is too long to read", RUNNING, UNREADABLE],
  ])("are counted and searched where the diagram cannot tell: %s", async (_case, runs, xml) => {
    const reads = guardRuntime({ count: { count: 3 }, listed: true })

    await expect(ProcessTasks.of(reads.runtime, ask(runs, xml))).resolves.toStrictEqual({
      count: 3,
    })
    expect(reads.searchOpenTasks).toHaveBeenCalledOnce()
  })

  test("are null where none is listed while a running token waits at a Camunda user task", async () => {
    const statistics = {
      "order-2": [statistic("charge", 1)],
      "order-1": [statistic("charge", 2), statistic("review", 1)],
    }
    const unsearched = guardRuntime({ count: { count: 0 }, statistics })
    const searched = guardRuntime({ count: { count: 1 }, statistics })

    await expect(ProcessTasks.of(unsearched.runtime, ask(BOTH_RUNNING))).resolves.toBeNull()
    await expect(ProcessTasks.of(searched.runtime, ask(BOTH_RUNNING))).resolves.toBeNull()
    expect(unsearched.searchOpenTasks).not.toHaveBeenCalled()
    expect(searched.searchOpenTasks).toHaveBeenCalledOnce()
    expect(unsearched.getElementStatistics.mock.calls).toEqual([
      [DefinitionId("order-2")],
      [DefinitionId("order-1")],
    ])
  })

  test("are null where a running token waits at an element the diagram does not name", async () => {
    const reads = guardRuntime({ statistics: { "order-2": [statistic("elsewhere", 1)] } })

    await expect(ProcessTasks.of(reads.runtime, ask())).resolves.toBeNull()
  })

  test("are judged as on a diagram that cannot tell where the ask hands none", async () => {
    const statistics = { "order-2": [statistic("charge", 1)] }
    const listed = guardRuntime({ count: { count: 2 }, listed: true })
    const unlisted = guardRuntime({ count: { count: 2 }, statistics })
    const undrawn = { key: ORDER, summaries: RUNNING, troubled: [] }

    await expect(ProcessTasks.of(listed.runtime, undrawn)).resolves.toStrictEqual({ count: 2 })
    await expect(ProcessTasks.of(unlisted.runtime, undrawn)).resolves.toBeNull()
    expect(listed.searchOpenTasks).toHaveBeenCalledOnce()
  })

  test("are the count where none is listed and no Camunda user task holds a running token", async () => {
    const statistics = { "order-2": [statistic("charge", 2), statistic("review", 0, 1)] }
    const reads = guardRuntime({ count: { count: 1 }, statistics })

    await expect(ProcessTasks.of(reads.runtime, ask())).resolves.toStrictEqual({ count: 1 })
    expect(reads.getElementStatistics.mock.calls).toEqual([[DefinitionId("order-2")]])
  })
})

describe("a process's open user tasks in a tenant whose versions run nothing", () => {
  test("are what the cluster lists there, without a diagram's or a statistics' read", async () => {
    const reads = guardRuntime({ count: { count: 2 }, listed: true })

    await expect(ProcessTasks.of(reads.runtime, ask(IDLE, NO_USER_TASK))).resolves.toStrictEqual({
      count: 2,
    })
    expect(reads.countOpenTasks.mock.calls).toEqual([[filterIn(null)]])
    expect(reads.getElementStatistics).not.toHaveBeenCalled()
  })

  test("are the count read where none is listed and nothing shows its instances run", async () => {
    const reads = guardRuntime()

    await expect(ProcessTasks.of(reads.runtime, ask(IDLE))).resolves.toStrictEqual({ count: 0 })
    expect(reads.countOpenTasks).toHaveBeenCalledOnce()
    expect(reads.searchOpenTasks).not.toHaveBeenCalled()
  })

  test.each([
    [
      "an instance with incident of a version",
      { ...ask([version("order-1", { withIncident: 1 })]) },
    ],
    ["an open incident of a version", { ...ask([version("order-1", { incidents: 1 })]) }],
    ["a row of its tenant", { ...ask(IDLE), troubled: [null] }],
  ])("are null where none is listed while %s shows its instances run", async (_case, asked) => {
    const reads = guardRuntime()

    await expect(ProcessTasks.of(reads.runtime, asked)).resolves.toBeNull()
  })

  test("are null where a task counted shows its instances run and none of the Camunda ones is listed", async () => {
    const reads = guardRuntime({ count: { count: 1 } })

    await expect(ProcessTasks.of(reads.runtime, ask(IDLE))).resolves.toBeNull()
    expect(reads.searchOpenTasks.mock.calls).toEqual([[filterIn(null), ONE_ROW]])
  })

  test("are counted in a tenant the ask names that holds no version, judged by its own rows", async () => {
    const reads = guardRuntime()
    const north = TenantId("pulse-north")
    const named = { ...ask(RUNNING, NO_USER_TASK), tenants: [north] }

    await expect(
      ProcessTasks.of(reads.runtime, { ...named, troubled: [north] }),
    ).resolves.toBeNull()
    await expect(ProcessTasks.of(reads.runtime, { ...named, troubled: [null] })).resolves.toEqual({
      count: 0,
    })
    expect(reads.countOpenTasks.mock.calls.map(([filter]) => filter)).toEqual([
      filterIn("pulse-north"),
      filterIn("pulse-north"),
    ])
  })
})

describe("a process's open user tasks summed over its tenants", () => {
  test("are each tenant's count summed, a lower bound where one is", async () => {
    const reads = guardRuntime({
      count: (filter) =>
        filter.tenantId === null ? { count: 1 } : { count: 10_000, atLeast: true },
      listed: true,
    })
    const summaries = [...RUNNING, version("north-1", { tenantId: "pulse-north", running: 2 })]

    await expect(ProcessTasks.of(reads.runtime, ask(summaries, null))).resolves.toStrictEqual({
      count: 10_001,
      atLeast: true,
    })
    expect(reads.countOpenTasks.mock.calls.map(([filter]) => filter)).toEqual([
      filterIn(null),
      filterIn("pulse-north"),
    ])
  })

  test("sum to null where one is, to 0 where none is counted, and stay exact where none stopped", () => {
    expect(ProcessTasks.sum([{ count: 1 }, null, { count: 2 }])).toBeNull()
    expect(ProcessTasks.sum([])).toStrictEqual({ count: 0 })
    expect(ProcessTasks.sum([{ count: 1 }, { count: 2, atLeast: true }])).toStrictEqual({
      count: 3,
      atLeast: true,
    })
    expect(ProcessTasks.sum([{ count: 1 }, { count: 2 }])).toStrictEqual({ count: 3 })
  })
})

describe("what a diagram tells of an element", () => {
  test("a user task may wait at a user task and at an element it does not name, a Camunda one at its Camunda user tasks", () => {
    const kinds = ProcessTasks.kinds(CAMUNDA_REVIEW.replace("charge", "charge-1"))
    const job = ProcessTasks.kinds(JOB_WORKER_REVIEW)

    expect(["review", "charge-1", "elsewhere"].map(kinds.mayHold)).toEqual([true, false, true])
    expect(["review", "charge-1", "elsewhere"].map(kinds.camunda)).toEqual([true, false, true])
    expect(["review", "charge"].map(job.camunda)).toEqual([false, false])
    expect(job.mayHold("review")).toBe(true)
  })

  test.each([
    ["unread", null],
    ["too long to read", UNREADABLE],
  ])("anything may wait anywhere where it is %s", (_case, xml) => {
    const kinds = ProcessTasks.kinds(xml)

    expect([kinds.mayHold("charge"), kinds.camunda("charge")]).toEqual([true, true])
  })
})

describe("the tenants whose rows show an incident", () => {
  test("are those of a row with an instance with incident or an open incident, once each, the tenant of none first", () => {
    const rows = [
      processOf(ORDER, { tenantId: "pulse-south", incidents: 1 }),
      processOf(ORDER, { tenantId: "pulse-east", running: 3 }),
      { ...processOf(ORDER, { tenantId: "pulse-north" }), incidents: 2 },
      processOf(ORDER, { incidents: 1 }),
      processOf("pulse-label", { tenantId: "pulse-south", incidents: 1 }),
    ]

    expect(ProcessTasks.troubledTenants(rows)).toEqual([
      null,
      TenantId("pulse-north"),
      TenantId("pulse-south"),
    ])
    expect(ProcessTasks.troubledTenants([])).toEqual([])
  })
})
