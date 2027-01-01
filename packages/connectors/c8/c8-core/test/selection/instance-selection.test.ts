import { type InstanceFilter, PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { InstanceSelection } from "../../src/selection/instance-selection.js"
import { clusterOf, instance } from "../support/selection-cluster.js"

const ORDER = instance(10, "order", 0)
const LABEL = instance(11, "label", 1, { caller: 10 })
const labels = (count: number, caller = 10) =>
  Array.from({ length: count }, (_, n) => instance(100 + n, "label", 2 + n, { caller }))

describe("InstanceSelection", () => {
  it("selects nothing without a filter, and sends nothing", async () => {
    const { runtime, asked } = clusterOf(ORDER)
    expect(await InstanceSelection.of(runtime, {})).toStrictEqual({ kind: "selection-not-found" })
    expect(await InstanceSelection.of(runtime, { latest: true })).toStrictEqual({
      kind: "selection-not-found",
    })
    expect(asked).toStrictEqual([])
  })

  it("selects the order by its business key, which the label it called carries too", async () => {
    const { runtime, asked } = clusterOf(ORDER, LABEL)
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1" })).toStrictEqual({
      kind: "selected",
      id: "10",
    })
    expect(asked).toStrictEqual([
      { businessKey: "B-1", lifecycle: "running", limit: 11 },
      { businessKey: "B-1", lifecycle: "ended", limit: 11 },
    ])
  })

  it("takes the order with latest, though the label it called started after it", async () => {
    const { runtime, asked } = clusterOf(ORDER, LABEL)
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1", latest: true })).toStrictEqual(
      { kind: "selected", id: "10" },
    )
    expect(asked).toStrictEqual([{ businessKey: "B-1", limit: 11 }])
  })

  it("selects a called instance by a process its caller does not match", async () => {
    const { runtime } = clusterOf(ORDER, LABEL)
    expect(await InstanceSelection.of(runtime, { bpmnProcessId: "label" })).toMatchObject({
      id: "11",
    })
    const asked = { businessKey: "B-1", bpmnProcessId: "label" }
    expect(await InstanceSelection.of(runtime, asked)).toMatchObject({ id: "11" })
    expect(await InstanceSelection.of(runtime, { ...asked, latest: true })).toMatchObject({
      id: "11",
    })
  })

  it("finds none", async () => {
    const { runtime, asked } = clusterOf(ORDER)
    for (const latest of [false, true]) {
      expect(await InstanceSelection.of(runtime, { businessKey: "B-2", latest })).toStrictEqual({
        kind: "selection-not-found",
      })
    }
    expect(asked).toHaveLength(3)
  })

  it("names the candidates running before ended, the newest first, at most 10", async () => {
    const ended = Array.from({ length: 6 }, (_, n) =>
      instance(30 + n, "order", 30 + n, { state: n === 0 ? "terminated" : "completed" }),
    )
    const running = Array.from({ length: 5 }, (_, n) =>
      instance(20 + n, "order", n, { state: n === 0 ? "suspended" : "running" }),
    )
    const unstarted = instance(50, "order", undefined)
    const { runtime } = clusterOf(...ended, ...running, unstarted)
    const refused = await InstanceSelection.of(runtime, { bpmnProcessId: "order" })
    expect(refused).toMatchObject({ kind: "selection-ambiguous", more: true })
    expect(refused).not.toHaveProperty("unsettled")
    if (refused.kind !== "selection-ambiguous") throw new Error("one selected")
    expect(refused.candidates.map(({ id }) => id)).toStrictEqual([
      "24",
      "23",
      "22",
      "21",
      "20",
      "50",
      "35",
      "34",
      "33",
      "32",
    ])
    expect(refused.candidates[4]).toStrictEqual({
      id: "20",
      key: "order",
      version: 1,
      businessKey: "B-1",
      state: "SUSPENDED",
      startTime: "2026-11-01T08:00:00.000Z",
    })
  })

  it("counts an instance once that ends between the two searches", async () => {
    const ended = { ...ORDER, state: "completed" as const }
    const searchInstances = ({ lifecycle }: { lifecycle?: string }) =>
      Promise.resolve({ items: [lifecycle === "running" ? ORDER : ended] })
    expect(
      await InstanceSelection.of({ searchInstances }, { bpmnProcessId: "order" }),
    ).toStrictEqual({ kind: "selected", id: "10" })
  })

  it("stops asking for callers that do not match, or that call in a circle", async () => {
    const foreign = clusterOf(instance(10, "order", 0, { key: "B-9" }), ...labels(12))
    expect(await InstanceSelection.of(foreign.runtime, { businessKey: "B-1" })).toMatchObject({
      kind: "selection-ambiguous",
      more: true,
    })
    expect(foreign.asked).toHaveLength(3)
    const deep = Array.from({ length: 14 }, (_, n) =>
      instance(200 + n, "step", n - 20, { caller: 199 + n }),
    )
    const chain = clusterOf(...deep, ...labels(12, 213))
    await InstanceSelection.of(chain.runtime, { businessKey: "B-1", latest: true })
    const readOn = chain.asked.findIndex(({ limit }) => limit === 1000)
    expect(chain.asked.slice(1, readOn)).toHaveLength(10)
    expect(chain.asked.slice(readOn + 1)).toStrictEqual([{ instanceIds: ["199"], limit: 1 }])
  })

  it("with latest, takes the newest of its 11 that no other match called", async () => {
    const { runtime, asked } = clusterOf(ORDER, ...labels(12), instance(30, "order", 20))
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1", latest: true })).toStrictEqual(
      { kind: "selected", id: "30" },
    )
    expect(asked).toHaveLength(2)
  })

  it("names 10 candidates without more where the cluster holds no other match", async () => {
    const orders = Array.from({ length: 10 }, (_, n) => instance(20 + n, "order", n))
    const { runtime } = clusterOf(...orders)
    const refused = await InstanceSelection.of(runtime, { businessKey: "B-1" })
    expect(refused).toMatchObject({ kind: "selection-ambiguous", more: false })
    const eleventh = clusterOf(...orders, instance(40, "order", 40, { state: "completed" }))
    expect(await InstanceSelection.of(eleventh.runtime, { businessKey: "B-1" })).toMatchObject({
      candidates: Array.from({ length: 10 }, (_, n) => ({ id: String(29 - n) })),
      more: true,
    })
  })

  it("orders candidates by their start whatever order the cluster hands them over in", async () => {
    const orders = [2, 0, 3, 1].map((n) => instance(20 + n, "order", n))
    const searchInstances = ({ lifecycle }: InstanceFilter) =>
      Promise.resolve({ items: lifecycle === "running" ? orders : [] })
    expect(await InstanceSelection.of({ searchInstances }, { businessKey: "B-1" })).toMatchObject({
      candidates: [{ id: "23" }, { id: "22" }, { id: "21" }, { id: "20" }],
    })
  })

  it("names one that ended between the two searches as it was first read", async () => {
    const other = instance(20, "order", 5)
    const searchInstances = ({ lifecycle }: InstanceFilter) =>
      Promise.resolve({
        items:
          lifecycle === "running" ? [other, ORDER] : [{ ...ORDER, state: "completed" as const }],
      })
    const refused = await InstanceSelection.of({ searchInstances }, { businessKey: "B-1" })
    expect(refused).toMatchObject({
      candidates: [
        { id: "20", state: "ACTIVE" },
        { id: "10", state: "ACTIVE" },
      ],
      more: false,
    })
  })
})

describe("InstanceSelection: the callers that the matches handed over leave out", () => {
  const ENDED_LABEL = { ...LABEL, state: "completed" as const }

  it.each([false, true])(
    "selects the order that shows only after the label it called, with latest %s",
    async (latest) => {
      const before = clusterOf(ENDED_LABEL)
      const after = clusterOf(ORDER, ENDED_LABEL)
      const searchInstances: typeof before.runtime.searchInstances = (filter, page) =>
        (filter.instanceIds === undefined ? before : after).runtime.searchInstances(filter, page)
      expect(
        await InstanceSelection.of({ searchInstances }, { businessKey: "B-1", latest }),
      ).toStrictEqual({ kind: "selected", id: "10" })
      expect(after.asked).toStrictEqual([{ instanceIds: ["10"], limit: 1 }])
    },
  )

  it("with latest, takes the order that shows late over one that started before it", async () => {
    const late = instance(20, "order", 5)
    const called = instance(21, "label", 6, { caller: 20 })
    const before = clusterOf(ORDER, called)
    const after = clusterOf(ORDER, late, called)
    const searchInstances: typeof before.runtime.searchInstances = (filter, page) =>
      (filter.instanceIds === undefined ? before : after).runtime.searchInstances(filter, page)
    const newest = { businessKey: "B-1", latest: true }
    expect(await InstanceSelection.of({ searchInstances }, newest)).toMatchObject({ id: "20" })
  })

  it("says of a called match that the cluster does not know its caller", async () => {
    const { runtime, asked } = clusterOf(ENDED_LABEL)
    const unknown = { kind: "selected", id: "11", callerUnknown: true }
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1" })).toStrictEqual(unknown)
    expect(asked).toHaveLength(3)
    const newest = { businessKey: "B-1", latest: true }
    expect(await InstanceSelection.of(runtime, newest)).toStrictEqual(unknown)
    const two = clusterOf(ENDED_LABEL, instance(20, "order", 2))
    expect(await InstanceSelection.of(two.runtime, { businessKey: "B-1" })).toMatchObject({
      candidates: [{ id: "20" }, { id: "11" }],
      callerUnknown: true,
    })
  })

  it("selects the caller of the same process by the process alone", async () => {
    const called = instance(11, "order", 1, { caller: 10, state: "completed" })
    const before = clusterOf(called)
    const after = clusterOf(ORDER, called)
    const searchInstances: typeof before.runtime.searchInstances = (filter, page) =>
      (filter.instanceIds === undefined ? before : after).runtime.searchInstances(filter, page)
    expect(
      await InstanceSelection.of({ searchInstances }, { bpmnProcessId: "order" }),
    ).toStrictEqual({ kind: "selected", id: "10" })
  })

  it("says nothing of a called match whose caller does not match", async () => {
    for (const caller of [
      instance(10, "order", 0, { key: "B-9" }),
      instance(10, "order", 0, { state: "completed" }),
    ]) {
      const { runtime } = clusterOf(caller, LABEL)
      const asked = { businessKey: "B-1", bpmnProcessId: "label" }
      expect(await InstanceSelection.of(runtime, asked)).toStrictEqual({
        kind: "selected",
        id: "11",
      })
    }
  })

  it("asks for each caller once, and for none it was handed", async () => {
    const page = [
      instance(20, "label", 5, { caller: 21 }),
      instance(21, "batch", 4, { caller: 50 }),
      instance(22, "label", 3, { caller: 50 }),
      instance(23, "label", 2, { caller: 51 }),
    ]
    const callers = [instance(50, "batch", 1, { caller: 51 })]
    const asked: (readonly string[])[] = []
    const searchInstances = ({ lifecycle, instanceIds }: InstanceFilter) => {
      if (instanceIds !== undefined) {
        asked.push(instanceIds)
        return Promise.resolve({ items: callers.filter(({ id }) => instanceIds.includes(id)) })
      }
      return Promise.resolve(
        lifecycle === "running" ? { items: page, next: PageCursor("more") } : { items: [] },
      )
    }
    const selected = await InstanceSelection.of({ searchInstances }, { businessKey: "B-1" })
    expect(asked).toStrictEqual([["50", "51"]])
    expect(selected).toMatchObject({ candidates: [{ id: "23" }, { id: "50" }], more: true })
  })
})

describe("InstanceSelection: the matches read on where the first leave it open", () => {
  const KEY = { businessKey: "B-1" }
  const ended = (count: number) =>
    labels(count).map((label) => ({ ...label, state: "completed" as const }))

  it("selects the one order among all it called, running and ended", async () => {
    const batch = instance(11, "batch", 1, { caller: 10 })
    const { runtime, asked } = clusterOf(ORDER, batch, ...labels(12, 11))
    expect(await InstanceSelection.of(runtime, KEY)).toStrictEqual({ kind: "selected", id: "10" })
    expect(asked).toStrictEqual([
      { ...KEY, lifecycle: "running", limit: 11 },
      { ...KEY, lifecycle: "ended", limit: 11 },
      { instanceIds: ["11"], limit: 1 },
      { instanceIds: ["10"], limit: 1 },
      { ...KEY, limit: 1000 },
    ])
    const both = clusterOf(ORDER, ...ended(12))
    expect(await InstanceSelection.of(both.runtime, KEY)).toStrictEqual({
      kind: "selected",
      id: "10",
    })
    expect(both.asked.slice(2)).toStrictEqual([{ ...KEY, limit: 1000 }])
  })

  it("names the orders it finds behind the first matches", async () => {
    const { runtime } = clusterOf(ORDER, instance(20, "order", 1), ...labels(12))
    expect(await InstanceSelection.of(runtime, KEY)).toStrictEqual({
      kind: "selection-ambiguous",
      candidates: [expect.objectContaining({ id: "20" }), expect.objectContaining({ id: "10" })],
      more: false,
    })
  })

  it("reads no further where the first matches name several, or with latest one", async () => {
    const orders = clusterOf(...Array.from({ length: 12 }, (_, n) => instance(300 + n, "order", n)))
    expect(await InstanceSelection.of(orders.runtime, KEY)).toMatchObject({ more: true })
    expect(orders.asked).toHaveLength(2)
    const newest = clusterOf(ORDER, ...labels(12), instance(30, "order", 20))
    await InstanceSelection.of(newest.runtime, { ...KEY, latest: true })
    expect(newest.asked.some(({ limit }) => limit === 1000)).toBe(false)
  })

  it("with latest, takes the newest behind its 11 that no other match called", async () => {
    const older = instance(5, "order", -5)
    const { runtime, asked } = clusterOf(older, ORDER, ...labels(12))
    expect(await InstanceSelection.of(runtime, { ...KEY, latest: true })).toStrictEqual({
      kind: "selected",
      id: "10",
    })
    expect(asked.at(-1)).toStrictEqual({ ...KEY, limit: 1000 })
  })

  it("settles among 1,000 matches, and refuses past them as unsettled", async () => {
    const running = 400
    const called = [...labels(running), ...ended(1100).slice(running)]
    for (const [latest, unsettled] of [
      [false, "one-of-more"],
      [true, "newest-all-called"],
    ] as const) {
      const most = clusterOf(ORDER, ...called.slice(0, 999))
      expect(await InstanceSelection.of(most.runtime, { ...KEY, latest })).toStrictEqual({
        kind: "selected",
        id: "10",
      })
      const { runtime, asked } = clusterOf(ORDER, ...called.slice(0, 1001))
      expect(await InstanceSelection.of(runtime, { ...KEY, latest })).toMatchObject({
        kind: "selection-ambiguous",
        candidates: [{ id: "10" }],
        more: true,
        unsettled,
      })
      const pages = asked.filter(({ instanceIds }) => instanceIds === undefined)
      expect(pages).toHaveLength(latest ? 2 : 3)
    }
  })

  it("names an order too that ends between the first matches and the read on", async () => {
    const older = instance(5, "order", -5)
    const before = clusterOf(older, ORDER, ...labels(12))
    const after = clusterOf({ ...older, state: "completed" }, ORDER, ...labels(12))
    const searchInstances: typeof before.runtime.searchInstances = (filter, page) =>
      (before.asked.length < 2 ? before : after).runtime.searchInstances(filter, page)
    expect(await InstanceSelection.of({ searchInstances }, KEY)).toMatchObject({
      kind: "selection-ambiguous",
      candidates: [{ id: "10" }, { id: "5" }],
      more: false,
    })
  })

  it("asks for the callers of the matches read on where there are still more", async () => {
    const batches = Array.from({ length: 30 }, (_, n) =>
      instance(5000 + n, "batch", 1, { caller: 10 }),
    )
    const called = Array.from({ length: 1100 }, (_, n) =>
      instance(100 + n, "label", 2000 - n, { caller: 5000 + (n % 30) }),
    )
    for (const [latest, unsettled] of [
      [false, "one-of-more"],
      [true, "newest-all-called"],
    ] as const) {
      const { runtime } = clusterOf(ORDER, ...batches, ...called)
      expect(await InstanceSelection.of(runtime, { ...KEY, latest })).toMatchObject({
        candidates: [{ id: "10" }],
        unsettled,
      })
    }
  })
})
