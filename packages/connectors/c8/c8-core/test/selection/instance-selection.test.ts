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
    const { runtime } = clusterOf(ORDER)
    for (const latest of [false, true]) {
      expect(await InstanceSelection.of(runtime, { businessKey: "B-2", latest })).toStrictEqual({
        kind: "selection-not-found",
      })
    }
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

  it("leaves one candidate unsettled where the cluster holds more matches", async () => {
    const batch = instance(11, "batch", 1, { caller: 10 })
    const { runtime, asked } = clusterOf(ORDER, batch, ...labels(12, 11))
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1" })).toMatchObject({
      kind: "selection-ambiguous",
      candidates: [{ id: "10" }],
      more: true,
      unsettled: "one-of-more",
    })
    expect(asked.slice(2)).toStrictEqual([
      { businessKey: "B-1", instanceIds: ["11"], limit: 1 },
      { businessKey: "B-1", instanceIds: ["10"], limit: 1 },
    ])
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
    await InstanceSelection.of(chain.runtime, { businessKey: "B-1" })
    expect(chain.asked).toHaveLength(12)
  })

  it("with latest, takes the newest no other match called, or names those past its 11", async () => {
    const latest = { businessKey: "B-1", latest: true }
    const newer = clusterOf(ORDER, ...labels(12), instance(30, "order", 20))
    expect(await InstanceSelection.of(newer.runtime, latest)).toStrictEqual({
      kind: "selected",
      id: "30",
    })
    const { runtime, asked } = clusterOf(ORDER, ...labels(12))
    expect(await InstanceSelection.of(runtime, latest)).toMatchObject({
      kind: "selection-ambiguous",
      candidates: [{ id: "10" }],
      more: true,
      unsettled: "newest-all-called",
    })
    expect(asked[0]).toStrictEqual({ businessKey: "B-1", limit: 11 })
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

describe("InstanceSelection: the callers past the matches handed over", () => {
  const CALLED_BY_NONE_THAT_MATCHES = instance(11, "label", 1, { caller: 99 })

  it("asks for none where the cluster handed over every match", async () => {
    for (const [latest, searches] of [
      [false, 2],
      [true, 1],
    ] as const) {
      const { runtime, asked } = clusterOf(CALLED_BY_NONE_THAT_MATCHES)
      expect(await InstanceSelection.of(runtime, { businessKey: "B-1", latest })).toStrictEqual({
        kind: "selected",
        id: "11",
      })
      expect(asked).toHaveLength(searches)
    }
  })

  it("asks where only the ended matches fill their page", async () => {
    const ended = labels(12).map((label) => ({ ...label, state: "completed" as const }))
    const { runtime, asked } = clusterOf(ORDER, ...ended)
    expect(await InstanceSelection.of(runtime, { businessKey: "B-1" })).toMatchObject({
      candidates: [{ id: "10" }],
      more: true,
      unsettled: "one-of-more",
    })
    expect(asked).toHaveLength(2)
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
