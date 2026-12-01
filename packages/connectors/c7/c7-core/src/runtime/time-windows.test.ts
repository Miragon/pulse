import { IsoTimestamp } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { engineWindowOf, hasTimeWindow } from "./time-windows.js"

const AFTER = IsoTimestamp("2026-12-01T10:00:00+01:00")
const BEFORE = IsoTimestamp("2026-12-01T10:00:00.250Z")

describe("engineWindowOf", () => {
  it("keeps the after bound of a query holding both inclusive and takes its before bound a millisecond early", () => {
    expect(engineWindowOf(AFTER, BEFORE, "inclusive")).toStrictEqual({
      after: "2026-12-01T09:00:00.000+0000",
      before: "2026-12-01T10:00:00.249+0000",
    })
  })

  it("takes the after bound of a query holding both exclusive a millisecond early and keeps its before bound", () => {
    expect(engineWindowOf(AFTER, BEFORE, "exclusive")).toStrictEqual({
      after: "2026-12-01T08:59:59.999+0000",
      before: "2026-12-01T10:00:00.250+0000",
    })
  })

  it("names only the bounds the window has", () => {
    expect(engineWindowOf(AFTER, undefined, "inclusive")).toStrictEqual({
      after: "2026-12-01T09:00:00.000+0000",
    })
    expect(engineWindowOf(undefined, BEFORE, "exclusive")).toStrictEqual({
      before: "2026-12-01T10:00:00.250+0000",
    })
    expect(engineWindowOf(undefined, undefined, "inclusive")).toStrictEqual({})
  })

  it("refuses a bound that names no instant before anything is sent", () => {
    expect(() => engineWindowOf("tomorrow" as IsoTimestamp, undefined, "inclusive")).toThrow(
      new RangeError('"tomorrow" names no instant to bound by'),
    )
  })
})

describe("hasTimeWindow", () => {
  it.each(["startedAfter", "startedBefore", "endedAfter", "endedBefore"] as const)(
    "sees a window in %s alone",
    (bound) => {
      expect(hasTimeWindow({ [bound]: AFTER })).toBe(true)
    },
  )

  it("sees none in a filter without a bound", () => {
    expect(hasTimeWindow({ lifecycle: "running", withIncident: true })).toBe(false)
  })
})
