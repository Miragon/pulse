/**
 * `engine_process_stats` on a Camunda 8 cluster (#767, slice B4), over the kit's fake engine on a
 * camunda8 profile, the runtime handed in as the engine contract's: running and instances with an
 * incident as the versions' counts give them, summed, the open root incidents as the engine
 * screen's list counts them; per bucket the contract's counts in a time window, exact or
 * `{ atLeast }` where the cluster stopped counting, a capped total its buckets' sum; the latest
 * diagram's end events listed with their counts null, its open user tasks counted
 * (process-stats.cluster-tasks.test.ts), and null for what the contract does not hold, each named
 * in `unread`; an unknown key or tenant refused; a failed count worded by the
 * contract's failure; a failed diagram a missing part. The tenants are
 * process-stats.cluster-tenants.test.ts', the floor process-stats.cluster-floors.test.ts', the
 * recorded cluster against the web app's process screen process-stats.numbers.test.ts', the real
 * cluster c8-runtime.engine.test.ts'.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type ProcessRuntime, RuntimeError } from "@miragon/pulse-engine-core"
import { FakeWorld } from "@miragon/pulse-engine-core/testing"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { textOf } from "./test-support/cluster-counts.js"
import { statsServer } from "./test-support/cluster-stats.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

/** Noon of the day the kit's world ran: its instances started at 08:00, one ended a second later. */
const NOW = "2026-10-21T12:00:00.000Z"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(NOW) })
})

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const { world } = FakeWorld.seed()
const ORDER_2 = world.definitionIds["order@2"]

const server = (patch?: (engine: ProcessRuntime) => Partial<ProcessRuntime>) =>
  statsServer(runtime, { patch })

const DAY_BEFORE = "2026-10-20T00:00:00.000Z"
const DAY = "2026-10-21T00:00:00.000Z"
const ORDER_END_EVENTS = ["Event_OrderReviewed", "Event_PaymentCharged", "Event_ShippedExpress"]
const UNKNOWN_PER_END_EVENT = Object.fromEntries(ORDER_END_EVENTS.map((id) => [id, null]))

/** The day before and today, by day, in UTC: the kit's world's instances in today's bucket. */
const TWO_DAYS = { processDefinitionKey: "pulse-order", bucket: "day", from: "2026-10-20" }

/** A window's filter as the tool asks the cluster, a process in every tenant. */
const window = (series: "started" | "ended", from: string, to: string) => ({
  bpmnProcessId: "pulse-order",
  [`${series}After`]: from,
  [`${series}Before`]: to,
})

describe("engine_process_stats on a Camunda 8 cluster", () => {
  it("counts now from the versions, each bucket by its window, and leaves the rest null, named", async () => {
    const { stats } = server()

    const data = await stats(TWO_DAYS)

    expect(data).toStrictEqual({
      engine: "cluster",
      processDefinitionKey: "pulse-order",
      processDefinitionName: "Order fulfillment",
      asOf: NOW,
      versions: { count: 2, latestVersion: 2, latestDefinitionId: ORDER_2 },
      now: {
        running: 3,
        incidents: 1,
        withIncident: 1,
        failedJobs: 1,
        openTasks: 2,
        startedLast24h: 4,
        endedLast24h: 1,
      },
      range: { from: DAY_BEFORE, to: NOW, bucket: "day", timeZone: "UTC" },
      history: { timeToLiveDays: null, keptFrom: null, recorded: true },
      totals: { started: 4, ended: 1 },
      buckets: [
        { start: DAY_BEFORE, end: DAY, started: 0, ended: 0, endedAt: UNKNOWN_PER_END_EVENT },
        { start: DAY, end: NOW, started: 4, ended: 1, endedAt: UNKNOWN_PER_END_EVENT },
      ],
      endEvents: [
        { activityId: "Event_OrderReviewed", name: "Order reviewed", ended: null, durations: null },
        {
          activityId: "Event_PaymentCharged",
          name: "Payment charged",
          ended: null,
          durations: null,
        },
        {
          activityId: "Event_ShippedExpress",
          name: "Shipped express",
          ended: null,
          durations: null,
        },
      ],
      durations: null,
      unread: [
        "history.timeToLiveDays",
        "history.keptFrom",
        "buckets.endedAt",
        "endEvents.ended",
        "endEvents.durations",
        "durations",
      ],
    })
  })

  it("asks each window from its start, inclusive, to its end, exclusive, and the totals first", async () => {
    const { asked, stats } = server()

    await stats(TWO_DAYS)

    const dayBefore = "2026-10-20T12:00:00.000Z"
    expect(asked.counts.slice(0, 4)).toStrictEqual([
      window("started", DAY_BEFORE, NOW),
      window("ended", DAY_BEFORE, NOW),
      window("started", dayBefore, NOW),
      window("ended", dayBefore, NOW),
    ])
    expect(asked.counts.slice(4)).toStrictEqual(
      expect.arrayContaining([
        window("started", DAY_BEFORE, DAY),
        window("started", DAY, NOW),
        window("ended", DAY_BEFORE, DAY),
        window("ended", DAY, NOW),
      ]),
    )
    expect(asked.counts).toHaveLength(8)
  })

  it("reads no bucket of a series the range holds none of, nor of a range of one bucket", async () => {
    const { asked, stats } = server()

    const dispatch = await stats({ ...TWO_DAYS, processDefinitionKey: "pulse-dispatch" })
    const hours = await stats({
      processDefinitionKey: "pulse-order",
      bucket: "hour",
      from: "2026-10-21T08:00:00Z",
      to: "2026-10-21T09:00:00Z",
    })

    expect(dispatch.totals).toStrictEqual({ started: 1, ended: 0 })
    expect(dispatch.buckets.map(({ ended }) => ended)).toStrictEqual([0, 0])
    expect(hours.buckets).toMatchObject([{ started: 4, ended: 1 }])
    const ends = asked.counts.filter(({ endedAfter }) => endedAfter !== undefined)
    // The dispatch's two totals of ends, the hour's two: no bucket of either.
    expect(ends).toHaveLength(4)
    expect(asked.counts).toHaveLength(4 + 2 + 4)
  })

  it("passes a capped count through as a lower bound", async () => {
    const capped = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      countInstances: async (filter) =>
        filter.startedAfter === DAY
          ? { count: 10_000, atLeast: true }
          : engine.countInstances(filter),
    })
    const { stats } = server(capped)

    const data = await stats(TWO_DAYS)

    expect(data.buckets.map(({ started }) => started)).toStrictEqual([0, { atLeast: 10_000 }])
    expect(data.totals).toStrictEqual({ started: 4, ended: 1 })
  })

  it("gives a capped total as its buckets' sum: exact where each is, else a lower bound", async () => {
    /** The range's starts past the cap, its days below it, today's capped where `todayCapped`. */
    const days =
      (todayCapped: boolean) =>
      (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
        countInstances: async (filter) => {
          if (filter.startedBefore === DAY) return { count: 6_000 }
          if (filter.startedAfter === DAY_BEFORE) return { count: 10_000, atLeast: true }
          if (filter.startedAfter !== DAY) return engine.countInstances(filter)
          return todayCapped ? { count: 10_000, atLeast: true } : { count: 5_713 }
        },
      })

    const exact = await server(days(false)).stats(TWO_DAYS)
    const capped = await server(days(true)).stats(TWO_DAYS)

    expect(exact.buckets.map(({ started }) => started)).toStrictEqual([6_000, 5_713])
    expect(exact.totals.started).toBe(11_713)
    expect(capped.totals.started).toStrictEqual({ atLeast: 16_000 })
  })

  it("gives the open incidents as the engine screen counts them, a lower bound where it is", async () => {
    // The engine screen's row of the key stopped at 10,000; each version's search did too, so
    // the versions summed would say 20,000: the answer says what the engine screen says (D2).
    const capped = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      listDefinitions: async () =>
        (await engine.listDefinitions()).map((row) =>
          row.latest.bpmnProcessId === "pulse-order"
            ? { ...row, incidents: 10_000, incidentsAtLeast: true }
            : row,
        ),
      listVersions: async (process, tenant) =>
        (await engine.listVersions(process, tenant)).map((version) => ({
          ...version,
          incidents: 10_000,
          incidentsAtLeast: true,
        })),
    })
    const { stats, engineScreen } = server(capped)

    const data = await stats(TWO_DAYS)
    const listed = (await engineScreen()).processes.find(
      ({ bpmnProcessId }) => bpmnProcessId === "pulse-order",
    )

    expect(data.now).toMatchObject({ running: 3, incidents: 10_000, incidentsAtLeast: true })
    expect(listed).toMatchObject({ incidents: 10_000, incidentsAtLeast: true })
  })

  it("refuses a key the cluster has no version of, never a view of zeros", async () => {
    const { call } = server()

    const result = await call({ ...TWO_DAYS, processDefinitionKey: "pulse-nowhere" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/pulse-nowhere/)
  })

  it("fails a count that fails with the contract's failure, never a 0 in its place", async () => {
    const failing = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      countInstances: async (filter) => {
        if (filter.endedAfter === DAY) throw new RuntimeError("unreachable", "The count failed.")
        return engine.countInstances(filter)
      },
    })
    const { call } = server(failing)

    const result = await call(TWO_DAYS)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[unreachable\] .*The count failed\./)
  })

  it("lists no end event where the diagram's read failed, and reads it again on the next call", async () => {
    let fail = true
    const flaky = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      getDiagramXml: (id) => {
        if (!fail) return engine.getDiagramXml(id)
        fail = false
        return Promise.reject(new RuntimeError("unreachable", "The diagram failed."))
      },
    })
    const { asked, stats } = server(flaky)

    const degraded = await stats(TWO_DAYS)
    const again = await stats(TWO_DAYS)

    expect(degraded.endEvents).toStrictEqual([])
    expect(degraded.buckets.map(({ endedAt }) => endedAt)).toStrictEqual([{}, {}])
    expect(degraded.processDefinitionName).toBe("Order fulfillment")
    expect(again.endEvents.map(({ activityId }) => activityId)).toStrictEqual(ORDER_END_EVENTS)
    expect(asked.diagrams).toStrictEqual([ORDER_2, ORDER_2])
    expect(asked.versions).toHaveLength(2)
  })
})
