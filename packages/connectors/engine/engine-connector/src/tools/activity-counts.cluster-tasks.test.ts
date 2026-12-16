/**
 * `engine_activity_counts` counts a Camunda 8 cluster's open user tasks per element (#841, slice
 * U3), over the kit's fake engine on a camunda8 profile, the runtime handed in as the engine
 * contract's: one count of the contract's open user tasks (`countOpenTasks`) per element the
 * diagram draws as a user task that holds a token in a version that runs something, or that holds
 * one in a version other than the diagram's (the diagram tells its own version's alone, #941), in
 * the key's process of each tenant where every version is counted, else in the version asked, and
 * where it counts any the oldest (`searchOpenTasks`, one row); every other element 0 without a
 * read; null where a Camunda user task runs a token while the cluster lists none (decision 13), 0
 * at a job-worker user task's or at one whose token an incident holds; a lower bound where the
 * cluster stopped counting, the oldest unknown where it counts tasks its search cannot list;
 * primary, so a failed count fails the call by the contract's failure; read with the answer, on its
 * floor of 30 s. The sums over a process's tenants are element-open-tasks.test.ts's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  type DefinitionId,
  ElementId,
  type ProcessRuntime,
  RuntimeError,
  type TaskCount,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import { FakeWorld } from "@miragon/pulse-engine-core/testing"
import type { ActivityCountsRow } from "../data/activity-counts-data.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { clusterServer, textOf } from "./test-support/cluster-counts.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const ORDER_1 = FakeWorld.seed().world.definitionIds["order@1"]
const REVIEW = ElementId("Activity_ReviewOrder")
const AT_REVIEW: TaskFilter = {
  bpmnProcessId: BpmnProcessId("pulse-order"),
  tenantId: null,
  elementId: REVIEW,
}
/** The charge, a service task where ORD-1002's incident on order@1 holds a token. */
const AT_CHARGE: TaskFilter = { ...AT_REVIEW, elementId: ElementId("Activity_ChargePayment") }
/** ORD-1001's review task, the world's oldest. */
const OLDEST_TASK = "2026-10-21T08:00:01.000Z"
const REVIEW_TAG = '<bpmn:userTask id="Activity_ReviewOrder" name="Review order">'

/** The task counts and searches the server asked, `answer` in place of the world's counts. */
function counting(answer?: (filter: TaskFilter) => TaskCount | undefined) {
  const counted: TaskFilter[] = []
  const searched: TaskFilter[] = []
  const patch = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
    countOpenTasks: (filter) => {
      counted.push(filter)
      const given = answer?.(filter)
      return given === undefined ? engine.countOpenTasks(filter) : Promise.resolve(given)
    },
    searchOpenTasks: (filter, page) => {
      searched.push(filter)
      expect(page).toEqual({ limit: 1 })
      return engine.searchOpenTasks(filter, page)
    },
  })
  return { counted, searched, patch }
}

/** Each row's open user tasks: its count, whether a lower bound, and the oldest's creation. */
const tasksOf = (activities: readonly ActivityCountsRow[]) =>
  Object.fromEntries(
    activities.map(({ activityId, openTasks, openTasksAtLeast, oldestOpenTask }) => [
      activityId,
      [openTasks, openTasksAtLeast === true, oldestOpenTask],
    ]),
  )

/** The world's diagrams, its review a Camunda user task (`zeebe:userTask`). */
const camundaUserTask = (engine: ProcessRuntime) => async (id: DefinitionId) =>
  (await engine.getDiagramXml(id))?.replace(
    REVIEW_TAG,
    `${REVIEW_TAG}<bpmn:extensionElements><zeebe:userTask/></bpmn:extensionElements>`,
  )

describe("engine_activity_counts counts a cluster's open user tasks per element", () => {
  it("counts each user task holding a token in its process's tenant with the oldest, every other element 0 unread", async () => {
    const { counted, searched, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    // ORD-1001 on order@1 and ORD-2001 on order@2 wait at the review. The charge is no user task
    // on order@2's diagram, but ORD-1002's incident holds its token on order@1, which that diagram
    // cannot tell of: its count, not the diagram, says none waits there.
    expect(tasksOf(order.activities)).toEqual({
      Activity_ReviewOrder: [2, false, OLDEST_TASK],
      Activity_ChargePayment: [0, false, null],
    })
    expect(counted).toEqual([AT_REVIEW, AT_CHARGE])
    expect(searched).toEqual([AT_REVIEW])
  })

  it("counts a version asked in that version alone", async () => {
    const { counted, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    const first = await counts({ processDefinitionKey: "pulse-order", version: 1 })

    expect(tasksOf(first.activities)).toMatchObject({
      Activity_ReviewOrder: [1, false, OLDEST_TASK],
    })
    expect(counted).toEqual([{ definitionId: ORDER_1, elementId: REVIEW }])
  })

  it("counts null where a Camunda user task runs a token while the cluster lists none, 0 at a job-worker user task", async () => {
    const none = counting(() => ({ count: 0 }))
    const camunda = clusterServer(runtime, {
      patch: (engine) => ({ ...none.patch(engine), getDiagramXml: camundaUserTask(engine) }),
    })
    const unlisted = await camunda.counts({ processDefinitionKey: "pulse-order" })
    const jobWorker = await clusterServer(runtime, { patch: none.patch }).counts({
      processDefinitionKey: "pulse-order",
    })

    // A grant the client lacks or an exporter lagging hides a task that waits: unknown, never 0.
    expect(tasksOf(unlisted.activities)).toMatchObject({
      Activity_ReviewOrder: [null, false, null],
    })
    // Without zeebe:userTask the review is a job-worker user task, counted from its job.
    expect(tasksOf(jobWorker.activities)).toMatchObject({ Activity_ReviewOrder: [0, false, null] })
    expect(none.searched).toEqual([])
  })

  it("reads an element whose token an incident holds, never null there", async () => {
    const { counted, patch } = counting(() => ({ count: 0 }))
    const held = (engine: ProcessRuntime) => async (id: DefinitionId) =>
      (await engine.getElementStatistics(id)).map((statistic) =>
        statistic.elementId === REVIEW ? { ...statistic, active: 0, incidents: 1 } : statistic,
      )
    const { counts } = clusterServer(runtime, {
      patch: (engine) => ({
        ...patch(engine),
        getDiagramXml: camundaUserTask(engine),
        getElementStatistics: held(engine),
      }),
    })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    // A task listener's incident holds its task open; one at its input does not create it.
    expect(tasksOf(order.activities)).toMatchObject({ Activity_ReviewOrder: [0, false, null] })
    expect(counted).toEqual([AT_REVIEW, AT_CHARGE])
  })

  it("counts a lower bound where the cluster stopped counting, the oldest unknown where its search lists not every task", async () => {
    const { patch } = counting(() => ({ count: 10_000, atLeast: true }))
    const { counts } = clusterServer(runtime, {
      patch: (engine) => ({
        ...patch(engine),
        searchOpenTasks: async (filter, page) => ({
          ...(await engine.searchOpenTasks(filter, page)),
          part: true,
        }),
      }),
    })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    expect(tasksOf(order.activities)).toMatchObject({ Activity_ReviewOrder: [10_000, true, null] })
    expect(order.activities.find(({ activityId }) => activityId === REVIEW)).toHaveProperty(
      "openTasksAtLeast",
      true,
    )
  })

  it("fails the call by the contract's failure where a count failed, and keeps nothing", async () => {
    let failing = true
    const { counted, patch } = counting(() => {
      if (failing) throw new RuntimeError("unreachable", "The cluster is down.")
      return undefined
    })
    const { call, counts } = clusterServer(runtime, { patch })

    const result = await call({ processDefinitionKey: "pulse-order" })
    failing = false
    const order = await counts({ processDefinitionKey: "pulse-order" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[unreachable\] The cluster is down\./)
    expect(tasksOf(order.activities)).toMatchObject({
      Activity_ReviewOrder: [2, false, OLDEST_TASK],
    })
    expect(counted).toHaveLength(4)
  })

  it("reads its counts with the answer, once in 30 s for every caller", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-07T12:00:00Z") })
    const { counted, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    await counts({ processDefinitionKey: "pulse-order" })
    await counts({ processDefinitionKey: "pulse-order" })
    vi.setSystemTime(Date.parse("2026-12-07T12:00:31Z"))
    await counts({ processDefinitionKey: "pulse-order" })

    expect(counted).toEqual([AT_REVIEW, AT_CHARGE, AT_REVIEW, AT_CHARGE])
  })
})
