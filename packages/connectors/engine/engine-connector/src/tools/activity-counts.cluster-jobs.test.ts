/**
 * `engine_activity_counts` counts a Camunda 8 cluster's jobs without retries per element (#841,
 * slice J6), over the kit's fake engine on a camunda8 profile, the runtime handed in as the engine
 * contract's: one count of the contract's open jobs without retries (`countJobs`) per element whose
 * statistics show an incident raised at it (an undivided container's too) in a version that runs
 * something, in the key's process of each tenant where every version is counted (the process's own
 * count's filter with the element, one count however many versions show it), else in each version
 * asked; every other element 0 without a read, a call activity whose incidents are its called
 * instances' among them; one count more in each such scope of the jobs that name no element
 * (decision 5), through the contract's search on a runtime that is no cluster's
 * (lib/engine/jobs-without-element.test.ts holds the cluster's count); a lower bound where the
 * cluster stopped counting or such a job exists; primary, so a failed count fails the call by the
 * contract's failure; and read with the answer, on its floor of 30 s.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  type DefinitionId,
  ElementId,
  type ElementStatistics,
  type JobCount,
  type JobFilter,
  type JobSummary,
  type ProcessRuntime,
  RuntimeError,
  TenantId,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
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

const ORDER_2 = FakeWorld.seed().world.definitionIds["order@2"]
const CHARGE = ElementId("Activity_ChargePayment")
const RENDER = ElementId("Activity_RenderLabel")
const WITHOUT_RETRIES = { withoutRetries: true } as const
const ORDER = { bpmnProcessId: BpmnProcessId("pulse-order"), tenantId: null, ...WITHOUT_RETRIES }
const AT_CHARGE = { ...ORDER, elementId: CHARGE }

/** The counts of jobs and the searches of them the server asked, `answer` in place of the world's. */
function counting(answer?: (filter: JobFilter) => JobCount | undefined) {
  const counted: JobFilter[] = []
  const searched: JobFilter[] = []
  const patch = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
    countJobs: (filter) => {
      counted.push(filter)
      const given = answer?.(filter)
      return given === undefined ? engine.countJobs(filter) : Promise.resolve(given)
    },
    searchJobs: (filter, page) => {
      searched.push(filter)
      return engine.searchJobs(filter, page)
    },
  })
  return { counted, searched, patch }
}

/** A row's jobs without retries: its count, and whether it is a lower bound. */
const jobsOf = (activities: readonly ActivityCountsRow[]) =>
  Object.fromEntries(
    activities.map(({ activityId, failedJobs, failedJobsAtLeast }) => [
      activityId,
      [failedJobs, failedJobsAtLeast === true],
    ]),
  )

/** The world's statistics, its charge holding an incident in order@2 too. */
const chargeInBoth = (engine: ProcessRuntime) => async (id: DefinitionId) => {
  const rows = await engine.getElementStatistics(id)
  if (id !== ORDER_2) return rows
  const charge: ElementStatistics = {
    elementId: CHARGE,
    active: 0,
    incidents: 2,
    incidentsInCalledInstances: 0,
  }
  return [...rows, charge]
}

describe("engine_activity_counts counts a cluster's jobs without retries per element", () => {
  it("counts each element with an incident raised there in its process's tenant, every other one 0 unread", async () => {
    const { counted, searched, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    // No version shows an incident at the review: it counts 0 without a read.
    expect(jobsOf(order.activities)).toEqual({
      Activity_ReviewOrder: [0, false],
      Activity_ChargePayment: [1, false],
    })
    expect(counted).toEqual([AT_CHARGE])
    expect(searched).toEqual([ORDER])
  })

  it("reads nothing at a call activity whose incidents are its called instances'", async () => {
    const { counted, searched, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    const dispatch = await counts({ processDefinitionKey: "pulse-dispatch" })

    expect(jobsOf(dispatch.activities)).toEqual({ Activity_PrintShippingLabel: [0, false] })
    expect(counted).toEqual([])
    expect(searched).toEqual([])
  })

  it("counts an element once in its tenant however many versions show it, a version asked alone", async () => {
    const { counted, searched, patch } = counting()
    const { counts } = clusterServer(runtime, {
      patch: (engine) => ({ ...patch(engine), getElementStatistics: chargeInBoth(engine) }),
    })

    const order = await counts({ processDefinitionKey: "pulse-order" })
    const second = await counts({ processDefinitionKey: "pulse-order", version: 2 })

    expect(jobsOf(order.activities)).toMatchObject({ Activity_ChargePayment: [1, false] })
    // ORD-1002's job is order@1's: order@2 holds none, though its statistics show an incident.
    expect(jobsOf(second.activities)).toMatchObject({ Activity_ChargePayment: [0, false] })
    const version = { definitionId: ORDER_2, ...WITHOUT_RETRIES }
    expect(counted).toEqual([AT_CHARGE, { ...version, elementId: CHARGE }])
    expect(searched).toEqual([ORDER, version])
  })

  it("counts a process in each tenant it is folded from, summed", async () => {
    const { counted, patch } = counting()
    const tenants = FakeWorld.seedWithTenants().state
    const { counts } = clusterServer(runtime, { patch, world: tenants })

    const label = await counts({ processDefinitionKey: "pulse-label" })

    const every = [null, TenantId("pulse-north"), TenantId("pulse-south")]
    expect(counted.map(({ tenantId }) => tenantId).sort()).toEqual([...every].sort())
    expect(counted.every(({ elementId }) => elementId === RENDER)).toBe(true)
    const engine = new FakeEngine(tenants)
    const perTenant = await Promise.all(
      every.map((tenantId) =>
        engine.countJobs({
          bpmnProcessId: BpmnProcessId("pulse-label"),
          tenantId,
          ...WITHOUT_RETRIES,
        }),
      ),
    )
    const summed = perTenant.reduce((sum, { count }) => sum + count, 0)
    expect(summed).toBeGreaterThan(1)
    expect(jobsOf(label.activities)).toMatchObject({ Activity_RenderLabel: [summed, false] })
  })

  it("counts a lower bound where the cluster stopped counting", async () => {
    const { patch } = counting((filter) =>
      filter.elementId === CHARGE ? { count: 10_000, atLeast: true } : undefined,
    )
    const { counts } = clusterServer(runtime, { patch })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    expect(jobsOf(order.activities)).toMatchObject({ Activity_ChargePayment: [10_000, true] })
  })

  it("counts each element counted in a scope a lower bound where a job there names no element", async () => {
    // The process's job without retries listed once more, as a cluster lists one it lost the
    // element of (8.9 with Elasticsearch): the element's count misses it.
    const lost = async (engine: ProcessRuntime, filter: JobFilter) => {
      const { items } = await engine.searchJobs(filter, { limit: 50 })
      const unnamed = items.map(({ id, retriesLeft }): JobSummary => ({ id, retriesLeft }))
      return { items: [...items, ...unnamed] }
    }
    const { counts } = clusterServer(runtime, {
      patch: (engine) => ({ searchJobs: (filter) => lost(engine, filter) }),
    })

    const order = await counts({ processDefinitionKey: "pulse-order" })

    expect(jobsOf(order.activities)).toEqual({
      Activity_ReviewOrder: [0, false],
      Activity_ChargePayment: [1, true],
    })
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
    expect(jobsOf(order.activities)).toMatchObject({ Activity_ChargePayment: [1, false] })
    expect(counted).toHaveLength(2)
  })

  it("reads its counts with the answer, once in 30 s for every caller", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-07T12:00:00Z") })
    const { counted, patch } = counting()
    const { counts } = clusterServer(runtime, { patch })

    await counts({ processDefinitionKey: "pulse-order" })
    await counts({ processDefinitionKey: "pulse-order" })
    vi.setSystemTime(Date.parse("2026-12-07T12:00:31Z"))
    await counts({ processDefinitionKey: "pulse-order" })

    expect(counted).toEqual([AT_CHARGE, AT_CHARGE])
  })
})
