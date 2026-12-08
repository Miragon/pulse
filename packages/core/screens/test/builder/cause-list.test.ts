import {
  BpmnProcessId,
  ElementId,
  IsoTimestamp,
  RuntimeError,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, type CauseFilter } from "../../src/builder/index.js"
import { Causes } from "./support/causes.js"

const CAUSE: CauseFilter = {
  bpmnProcessId: BpmnProcessId("order"),
  elementId: ElementId("charge"),
  type: "failedJob",
  signature: "card declined for order <n>",
}

const NOW = () => Causes.AS_OF

describe("the cause list's reads", () => {
  test("read the heads and the newest incidents to the limit, the time asked once first", async () => {
    const { reads, calls, scans, counts } = Causes.reads({})
    const times: number[] = []

    await CauseList.read("prod-a", Causes.request(), reads, () => {
      times.push(calls.length)
      return Causes.AS_OF
    })

    expect(times).toEqual([0])
    expect(calls).toEqual(["listDefinitions", "newestIncidents"])
    expect(scans).toStrictEqual([[{}, 2_000]])
    expect(counts).toEqual([])
  })

  test("push process, tenant, element, type and before into the walk, never signature or search", async () => {
    const { reads, scans, counts } = Causes.reads({})
    const before = IsoTimestamp("2026-12-08T09:00:00.000Z")
    const filter: CauseFilter = { ...CAUSE, tenantId: TenantId("north"), before, search: "card" }

    await CauseList.read("prod-a", Causes.request({ filter, limit: 1_000 }), reads, NOW)

    const expected = {
      bpmnProcessId: "order",
      tenantId: "north",
      elementId: "charge",
      type: "failedJob",
      createdBefore: before,
    }
    expect(scans).toStrictEqual([[expected, 1_000]])
    expect(counts).toStrictEqual([expected])
  })

  test("ask a tenant of none as null, and every tenant where the filter names none", () => {
    const none = Causes.request({
      filter: { bpmnProcessId: BpmnProcessId("order"), tenantId: null },
    })

    expect(CauseList.scanFilter(none)).toStrictEqual({ bpmnProcessId: "order", tenantId: null })
    expect(CauseList.scanFilter(Causes.request({ filter: { type: "failedJob" } }))).toStrictEqual({
      type: "failedJob",
    })
  })

  test("count at the element and type on a cause's first page alone", () => {
    const { signature, ...elementAndType } = CAUSE

    expect(signature).toBeDefined()
    expect(CauseList.countsAtElement(Causes.request({ filter: CAUSE }))).toBe(true)
    expect(CauseList.countsAtElement(Causes.request({ filter: elementAndType }))).toBe(false)
    expect(CauseList.countsAtElement(Causes.request())).toBe(false)
    expect(
      CauseList.countsAtElement(Causes.request({ filter: CAUSE, after: Causes.at(5) + "|inc-1" })),
    ).toBe(false)
  })

  test("keep the count at the element as read, null where it failed, never 0", async () => {
    const counted = Causes.reads({ count: { count: 2_431, atLeast: true } })
    const failed = Causes.reads({ count: new RuntimeError("unreachable", "down") })
    const request = Causes.request({ filter: CAUSE })

    const [model, degraded] = await Promise.all([
      CauseList.read("prod-a", request, counted.reads, NOW),
      CauseList.read("prod-a", request, failed.reads, NOW),
    ])

    expect(model.cause?.atElement).toStrictEqual({ count: 2_431, atLeast: true })
    expect(degraded.cause).toHaveProperty("atElement", null)
    expect(counted.calls).toContain("countIncidents")
  })

  test("fail as the heads or the walk fail: both are the list", async () => {
    const failure = new RuntimeError("unreachable", "down")
    const heads = Causes.reads({})
    const walk = Causes.reads({})
    const brokenHeads = { ...heads.reads, listDefinitions: () => Promise.reject(failure) }
    const brokenWalk = { ...walk.reads, newestIncidents: () => Promise.reject(failure) }

    for (const reads of [brokenHeads, brokenWalk]) {
      await expect(CauseList.read("prod-a", Causes.request(), reads, NOW)).rejects.toBe(failure)
    }
  })
})

describe("a cause's later page", () => {
  const raised = Causes.at(30)
  const after = `${raised}|inc-0007`

  test("reads the walk alone, raised before the cursor's instant and a millisecond", async () => {
    const items = [
      ...Causes.many(6, 4, { minutesAgo: 30 }),
      Causes.incident(10, { minutesAgo: 40 }),
    ]
    const { reads, calls, scans } = Causes.reads({ items })
    const before = IsoTimestamp("2026-12-08T09:45:00.000Z")
    const filter = { ...CAUSE, before }

    const model = await CauseList.read("prod-a", Causes.request({ filter, after }), reads, NOW)

    expect(calls).toEqual(["newestIncidents"])
    expect(scans[0]?.[0]).toMatchObject({ createdBefore: "2026-12-08T09:30:00.001Z" })
    expect(model.list).toBeUndefined()
    expect(model.cause?.atElement).toBeUndefined()
    expect(model.cause?.rows.map(({ id }) => id)).toEqual(["inc-0008", "inc-0009", "inc-0010"])
    expect(model.cause?.next).toBeUndefined()
  })

  test("reads no later than the filter's own before where it is earlier than the cursor", () => {
    const before = IsoTimestamp("2026-12-08T09:00:00.000Z")

    expect(
      CauseList.scanFilter(Causes.request({ filter: { ...CAUSE, before }, after })),
    ).toMatchObject({ createdBefore: before })
    expect(CauseList.scanFilter(Causes.request({ filter: CAUSE, after }))).toMatchObject({
      createdBefore: "2026-12-08T09:30:00.001Z",
    })
  })

  test("refuses a cursor without its cause, or one of no cursor's form, before it reads", async () => {
    const { signature, ...elementAndType } = CAUSE
    const { reads, calls } = Causes.reads({})

    expect(signature).toBeDefined()
    await expect(
      CauseList.read("prod-a", Causes.request({ filter: elementAndType, after }), reads, NOW),
    ).rejects.toThrow(
      new RangeError("A cursor of a cause's incidents needs its element, type and signature."),
    )
    await expect(
      CauseList.read("prod-a", Causes.request({ filter: CAUSE, after: "inc-0007" }), reads, NOW),
    ).rejects.toThrow(new RangeError('"inc-0007" is no cursor of a cause\'s incidents.'))
    expect(() =>
      CauseList.scanFilter(Causes.request({ filter: CAUSE, after: "|inc-0007" })),
    ).toThrow(RangeError)
    expect(calls).toEqual([])
    expect(() =>
      CauseList.later({
        engine: "prod-a",
        asOf: Causes.AS_OF,
        request: Causes.request({ after }),
        scan: Causes.scan([]),
      }),
    ).toThrow(RangeError)
  })
})
