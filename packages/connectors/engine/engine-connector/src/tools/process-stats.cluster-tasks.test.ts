/**
 * `engine_process_stats` on a Camunda 8 cluster counts its open user tasks (#841, slice U4), over
 * the kit's world with its tenant world's instances (`FakeWorld.seedWithTenants`): the key's
 * process in each tenant its counted versions span, one count of the contract's open user tasks a
 * tenant (`countOpenTasks`), summed, a lower bound where the cluster stopped counting one; 0
 * without a read where no version of a tenant runs something, or where the diagram draws no user
 * task and only its version runs. Decision 13 carried to the process: where a Camunda user task
 * may run, one search of one row (`searchOpenTasks`) tells whether the cluster lists one of the
 * tenant's tasks; where it lists none and the running versions' statistics hold a token at a
 * Camunda user task (or at an element the diagram cannot tell), the count is null, never 0 nor the
 * job-worker tasks alone. Primary, as on Camunda 7: a failed count fails the call.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  type DefinitionId,
  type OpenTask,
  type ProcessRuntime,
  RuntimeError,
  type TaskCount,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { textOf } from "./test-support/cluster-counts.js"
import { statsServer } from "./test-support/cluster-stats.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T12:00:00.000Z") })
})

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const ORDER = { processDefinitionKey: "pulse-order", bucket: "day", from: "2026-10-21" }
const REVIEW_TAG = '<bpmn:userTask id="Activity_ReviewOrder" name="Review order">'

/** What the server asked of the tasks: each count's and search's filter, each version's statistics. */
interface Asked {
  readonly counted: TaskFilter[]
  readonly searched: TaskFilter[]
  readonly statistics: string[]
}

/** How a case answers: a count, a search's rows, the diagrams, in place of the world's. */
interface Answers {
  readonly count?: (filter: TaskFilter) => TaskCount
  readonly listed?: readonly OpenTask[]
  readonly diagram?: (xml: string | undefined) => string | undefined
}

/** The world's runtime, recording what is asked of the tasks, `answers` in place of its own. */
function counting(answers: Answers = {}) {
  const asked: Asked = { counted: [], searched: [], statistics: [] }
  const patch = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
    countOpenTasks: (filter) => {
      asked.counted.push(filter)
      return answers.count === undefined
        ? engine.countOpenTasks(filter)
        : Promise.resolve(answers.count(filter))
    },
    searchOpenTasks: (filter, page) => {
      asked.searched.push(filter)
      expect(page).toEqual({ limit: 1 })
      const listed = answers.listed
      return listed === undefined
        ? engine.searchOpenTasks(filter, page)
        : Promise.resolve({ items: listed })
    },
    getElementStatistics: (id) => {
      asked.statistics.push(id)
      return engine.getElementStatistics(id)
    },
    getDiagramXml: async (id: DefinitionId) =>
      (answers.diagram ?? ((xml) => xml))(await engine.getDiagramXml(id)),
  })
  return { asked, patch }
}

/** The world's diagrams, its review a Camunda user task (`zeebe:userTask`). */
const camundaReview = (xml: string | undefined) =>
  xml?.replace(
    REVIEW_TAG,
    `${REVIEW_TAG}<bpmn:extensionElements><zeebe:userTask/></bpmn:extensionElements>`,
  )

/** pulse-order's process in its tenant, as the cluster is asked. */
const ORDER_TASKS = { bpmnProcessId: "pulse-order", tenantId: null }

describe("engine_process_stats counts a cluster's open user tasks", () => {
  it("in the key's tenant, one count, its search telling the cluster lists one", async () => {
    const { asked, patch } = counting()
    const { stats } = statsServer(runtime, { patch })

    const data = await stats(ORDER)

    // ORD-1001 on order@1 and ORD-2001 on order@2 wait at the review.
    expect(data.now).toMatchObject({ openTasks: 2, running: 3 })
    expect(data.now).not.toHaveProperty("openTasksAtLeast")
    expect(data.unread).not.toContain("now.openTasks")
    expect(asked.counted).toEqual([ORDER_TASKS])
    expect(asked.searched).toEqual([ORDER_TASKS])
    expect(asked.statistics).toEqual([])
  })

  it("in each tenant the key's versions span, summed, a lower bound where one count is one", async () => {
    const counts: Readonly<Record<string, TaskCount>> = {
      none: { count: 1 },
      "pulse-north": { count: 2 },
      "pulse-south": { count: 10_000, atLeast: true },
    }
    const { asked, patch } = counting({ count: ({ tenantId }) => counts[tenantId ?? "none"] })
    const { stats } = statsServer(runtime, { patch })

    const data = await stats({ ...ORDER, processDefinitionKey: "pulse-label" })

    expect(data.now).toMatchObject({ openTasks: 10_003, openTasksAtLeast: true })
    expect(asked.counted.map(({ tenantId }) => String(tenantId)).sort()).toEqual([
      "null",
      "pulse-north",
      "pulse-south",
    ])
  })

  it("in the tenant named alone", async () => {
    const { asked, patch } = counting()
    const { stats } = statsServer(runtime, { patch })

    const data = await stats({
      ...ORDER,
      processDefinitionKey: "pulse-claim",
      tenantId: "pulse-north",
    })

    // CLM-N-1 waits at the claim's check, the tenant world's user task.
    expect(data.now.openTasks).toBe(1)
    expect(asked.counted).toEqual([{ bpmnProcessId: "pulse-claim", tenantId: "pulse-north" }])
  })

  it("counts 0 without a read where no version runs, or the diagram draws no user task and only its version runs", async () => {
    const quiet = counting()
    const idle = statsServer(runtime, {
      patch: (engine) => ({
        ...quiet.patch(engine),
        listVersions: async (process, tenant) =>
          (await engine.listVersions(process, tenant)).map((version) => ({
            ...version,
            running: 0,
          })),
      }),
    })
    expect((await idle.stats(ORDER)).now.openTasks).toBe(0)
    expect(quiet.asked.counted).toEqual([])

    const plain = counting()
    const dispatch = statsServer(runtime, { patch: plain.patch })
    const data = await dispatch.stats({ ...ORDER, processDefinitionKey: "pulse-dispatch" })
    expect(data.now).toMatchObject({ running: 1, openTasks: 0 })
    expect(plain.asked.counted).toEqual([])
  })
})

describe("engine_process_stats's open user tasks where the cluster lists none (decision 13)", () => {
  it("are null where a Camunda user task runs a token, never 0 nor the job-worker tasks alone", async () => {
    for (const count of [0, 1]) {
      const { asked, patch } = counting({
        count: () => ({ count }),
        listed: [],
        diagram: camundaReview,
      })
      const { stats } = statsServer(runtime, { patch })

      const data = await stats(ORDER)

      expect(data.now.openTasks).toBeNull()
      expect(data.now).not.toHaveProperty("openTasksAtLeast")
      expect(asked.searched).toHaveLength(count)
      expect(asked.statistics).toHaveLength(2)
    }
  })

  it("are null where the diagram is unread and a token runs", async () => {
    const { patch } = counting({ count: () => ({ count: 0 }), diagram: () => undefined })
    const { stats } = statsServer(runtime, { patch })

    expect((await stats(ORDER)).now.openTasks).toBeNull()
  })

  it("are the count where no Camunda user task runs a token: the world's review is a job-worker one", async () => {
    const { asked, patch } = counting({ count: () => ({ count: 0 }) })
    const { stats } = statsServer(runtime, { patch })

    const data = await stats(ORDER)

    expect(data.now.openTasks).toBe(0)
    expect(asked.statistics).toHaveLength(2)
  })

  it("are the count unsearched where the diagram rules a Camunda user task out", async () => {
    const { asked, patch } = counting({ count: () => ({ count: 0 }) })
    const { stats } = statsServer(runtime, {
      patch: (engine) => ({
        ...patch(engine),
        // Only the diagram's version, order@2, runs: its review is a job-worker user task.
        listVersions: async (process, tenant) =>
          (await engine.listVersions(process, tenant)).map((version) =>
            version.definition.version === 2 ? version : { ...version, running: 0 },
          ),
      }),
    })

    const data = await stats(ORDER)

    expect(data.now.openTasks).toBe(0)
    expect(asked.counted).toEqual([ORDER_TASKS])
    expect(asked.searched).toEqual([])
    expect(asked.statistics).toEqual([])
  })

  it("fail the call where a count fails, with the contract's failure, never a 0 in its place", async () => {
    const failing = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      ...counting().patch(engine),
      countOpenTasks: () =>
        Promise.reject(new RuntimeError("unreachable", "The task count failed.")),
    })
    const { call } = statsServer(runtime, { patch: failing })

    const result = await call(ORDER)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[unreachable\] .*The task count failed\./)
  })
})
