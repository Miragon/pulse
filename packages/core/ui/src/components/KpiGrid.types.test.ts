import { describe, expect, expectTypeOf, it } from "vitest"
import type { KpiCell, TrendDirection } from "../index.js"

/**
 * A page computes a tile's trend in a function of its own, which names its result by the root
 * entry's `TrendDirection` (the starter's exports audit of 2026-12-10). Types are erased at run
 * time: `pnpm typecheck` holds the names.
 */
function trendOf(now: number, before: number): TrendDirection {
  if (now === before) return "flat"
  return now > before ? "up" : "down"
}

describe("a tile's trend direction", () => {
  it("is the type KpiCell's trendDirection takes, named by the root entry", () => {
    expectTypeOf<KpiCell["trendDirection"]>().toEqualTypeOf<TrendDirection | undefined>()
    const cell: KpiCell = { label: "open", value: 12, trendDirection: trendOf(12, 9) }
    expect([cell.trendDirection, trendOf(9, 12), trendOf(3, 3)]).toEqual(["up", "down", "flat"])
  })
})
