import { ElementId, IncidentId, type Incident } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, ScreenJson, type CauseFilter } from "../../src/builder/index.js"
import type { CauseListData } from "../../src/index.js"
import { Causes } from "./support/causes.js"

const CAUSE: CauseFilter = {
  elementId: ElementId("charge"),
  type: "failedJob",
  signature: "card declined for order <n>",
}
const DEFINITIONS = [Causes.summary("order", 100)]

const first = (items: readonly Incident[], truncated = false, filter: CauseFilter = CAUSE) =>
  Causes.data({ definitions: DEFINITIONS, items, truncated }, Causes.request({ filter }))

const later = (items: readonly Incident[], after: string, truncated = false): CauseListData =>
  ScreenJson.causeList(
    CauseList.later({
      engine: "prod-a",
      asOf: Causes.AS_OF,
      request: Causes.request({ filter: CAUSE, after }),
      scan: Causes.scan(items, truncated),
    }),
  )

const idsOf = (data: CauseListData) => data.cause?.rows.map(({ id }) => id)

describe("a cause's incidents", () => {
  test("are its rows newest first, by id at one instant, 50 a page, another message's left out", () => {
    const data = first([
      ...Causes.many(1, 55, { minutesAgo: 30 }),
      Causes.incident(100, { minutesAgo: 5 }),
      Causes.incident(200, { message: "Printer offline", minutesAgo: 1 }),
    ])

    expect(idsOf(data)?.slice(0, 3)).toEqual(["inc-0100", "inc-0001", "inc-0002"])
    expect(idsOf(data)).toHaveLength(50)
    expect(data.cause?.next).toBe(`${Causes.at(30)}|inc-0049`)
    expect(data.groups?.map(({ count }) => count)).toEqual([56])
    expect(data.cause).not.toHaveProperty("atElement")
  })

  test("continue from the instant of the walk's oldest where the read stopped, whatever its message", () => {
    const data = first(
      [
        Causes.incident(1, { minutesAgo: 10 }),
        Causes.incident(2, { minutesAgo: 20 }),
        Causes.incident(3, { minutesAgo: 30 }),
        Causes.incident(4, { minutesAgo: 40, message: "Printer offline" }),
      ],
      true,
    )

    expect(idsOf(data)).toEqual(["inc-0001", "inc-0002", "inc-0003"])
    expect(data.cause?.next).toBe(`${Causes.at(40)}|`)
  })

  test("hold back the oldest instant of a stopped read, which it may hold in part, and read it whole next", () => {
    const keyed = (id: string, minutesAgo: number) => ({
      ...Causes.incident(1, { minutesAgo }),
      id: IncidentId(id),
    })
    const read = keyed("2251799813685249", 30)
    const unread = keyed("11258999068426241", 30)
    const data = first([keyed("4503599627370497", 10), read], true)
    const next = `${Causes.at(30)}|`

    expect(idsOf(data)).toEqual(["4503599627370497"])
    expect(data.cause?.next).toBe(next)
    expect(CauseList.scanFilter(Causes.request({ filter: CAUSE, after: next }))).toMatchObject({
      createdBefore: Causes.through(30),
    })
    expect(idsOf(later([read, unread], next))).toEqual(["11258999068426241", "2251799813685249"])
  })

  test("show a stopped read's one instant whole where it holds no newer one, a run longer than the read", () => {
    const data = first(Causes.many(1, 3, { minutesAgo: 30 }), true)

    expect(idsOf(data)).toEqual(["inc-0001", "inc-0002", "inc-0003"])
    expect(data.cause?.next).toBe(`${Causes.at(30)}|inc-0003`)
  })

  test("end where the read was complete, or stopped holding nothing", () => {
    expect(first(Causes.many(1, 50)).cause?.next).toBeNull()
    expect(first([], true).cause).toStrictEqual({ rows: [], next: null })
  })

  test("are no part of a view that names no whole cause", () => {
    const { signature, ...elementAndType } = CAUSE

    expect(signature).toBeDefined()
    expect(first(Causes.many(1, 2), false, elementAndType)).not.toHaveProperty("cause")
  })

  test("are found by a part of their instance's or incident's id, the counts as read", () => {
    const items = Causes.many(1, 12)
    const found = (search: string) => first(items, false, { ...CAUSE, search })

    expect(idsOf(found("pi-0002"))).toEqual(["inc-0002"])
    expect(idsOf(found(" INC-001"))).toEqual(["inc-0010", "inc-0011", "inc-0012"])
    expect(found("pi-0002").groups?.map(({ count }) => count)).toEqual([12])
  })

  test("continue past the last row that matches a search", () => {
    const items = [...Causes.many(1, 60), Causes.incident(61, { minutesAgo: 600 })]
    const data = first(items, true, { ...CAUSE, search: "inc-00" })

    expect(idsOf(data)?.at(-1)).toBe("inc-0050")
    expect(data.cause?.next).toBe(`${Causes.at(120)}|inc-0050`)
  })
})

describe("a cause's later page", () => {
  const cursor = `${Causes.at(30)}|inc-0005`

  test("holds the rows after its cursor alone: at its instant those after its id, then the older", () => {
    const data = later(
      [
        Causes.incident(9, { minutesAgo: 29 }),
        Causes.incident(3, { minutesAgo: 30 }),
        Causes.incident(5, { minutesAgo: 30 }),
        Causes.incident(7, { minutesAgo: 30 }),
        Causes.incident(1, { minutesAgo: 31 }),
        Causes.incident(2, { minutesAgo: 32, message: "Printer offline" }),
        Causes.incident(4, { minutesAgo: 33 }),
      ],
      cursor,
      true,
    )

    expect(idsOf(data)).toEqual(["inc-0007", "inc-0001"])
    expect(data.cause?.next).toBe(`${Causes.at(33)}|`)
    expect(data).toMatchObject({ totals: null, processes: null, groups: null, types: null })
    expect(data.cause).not.toHaveProperty("atElement")
  })

  test("ends where the walk holds nothing beyond its cursor", () => {
    const data = later(
      [Causes.incident(3, { minutesAgo: 30 }), Causes.incident(5, { minutesAgo: 30 })],
      cursor,
      true,
    )

    expect(data.cause).toStrictEqual({ rows: [], next: null })
  })

  test("names the read it came from", () => {
    const data = later([Causes.incident(1, { minutesAgo: 31 })], cursor)

    expect(data.read).toStrictEqual({
      limit: 2_000,
      incidents: 1,
      complete: true,
      olderBefore: null,
    })
  })
})
