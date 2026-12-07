/**
 * The cursor rule of the incident search a surface checks a typed cursor by before it reads
 * (`isIncidentCursor`): without an element a cursor of `TiedPages`, at an element the places of
 * the element's list and its multi-instance body's (`ElementLists`), each a cursor of `TiedPages`
 * or `-` for a list read to its end. What it holds, the search reads; what it refuses, the search
 * fails as a `RangeError` before it reads.
 */

import { ElementId, PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import {
  incidentsOf,
  rootIncident,
  searchOver,
  secondsBefore,
} from "../testing/incident-search.test-support.js"
import type { Route } from "../testing/fake-port.js"
import { ElementLists } from "./element-lists.js"
import { isIncidentCursor } from "./incident-search.js"

const AT_CHARGE = { elementId: ElementId("Activity_Charge") }

/** Three incidents at the charge, a second apart, the newest first, and none at its body. */
const ROWS = [0, 1, 2].map((seconds) => rootIncident(`inc-${seconds}`, secondsBefore(seconds)))
const AT_THE_CHARGE: Route = (input) =>
  input.query.activityId === AT_CHARGE.elementId ? incidentsOf(ROWS)(input) : []

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("the search did not fail")
}

describe("isIncidentCursor at an element", () => {
  it("holds the cursor the element's search hands out, which reads its next page", async () => {
    const { search } = searchOver(AT_THE_CHARGE)

    const first = await search.search(AT_CHARGE, { limit: 2 })
    const after = first.next ?? expect.fail("the element's first page names no next")
    const second = await search.search(AT_CHARGE, { limit: 2, after })

    expect(after).toContain(",")
    expect(isIncidentCursor(after, AT_CHARGE)).toBe(true)
    expect(isIncidentCursor(after)).toBe(false)
    expect(second.items.map(({ id }) => id)).toEqual(["inc-2"])
  })

  it.each(["0,-", "-,-", "50.2,7", "6,50~"])("holds %j, the places of both lists", (cursor) => {
    expect(isIncidentCursor(cursor, AT_CHARGE)).toBe(true)
  })

  it.each(["0", "-", "", "0,", ",0", "0,0,0", "x,-", "0;1", "order%3A1=0,-"])(
    "refuses %j, which the element's search fails before it reads",
    async (cursor) => {
      const { port, search } = searchOver(AT_THE_CHARGE)

      expect(isIncidentCursor(cursor, AT_CHARGE)).toBe(false)
      expect(
        await rejection(search.search(AT_CHARGE, { limit: 2, after: PageCursor(cursor) })),
      ).toBeInstanceOf(RangeError)
      expect(port.calls).toEqual([])
    },
  )

  it("holds an element's cursor without an element only where it is one of `TiedPages`", () => {
    expect(isIncidentCursor("50.2", {})).toBe(true)
    expect(isIncidentCursor("50.2,-", {})).toBe(false)
  })
})

describe("ElementLists.isCursor", () => {
  it("holds as many places as the scope has lists", () => {
    expect(ElementLists.isCursor("0", 1)).toBe(true)
    expect(ElementLists.isCursor("0,-", 1)).toBe(false)
    expect(ElementLists.isCursor("0,-,7", 3)).toBe(true)
    expect(ElementLists.isCursor("0,-", 3)).toBe(false)
  })
})
