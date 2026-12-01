import { describe, expect, it } from "vitest"
import { textWidth } from "./chart-layout.js"
import { cutLabel, heatGeometry, rowGutter, rowStepOf, RING_ROOM } from "./heat-layout.js"

/**
 * A heat grid's geometry at 360, 720 and 1240 px: the cells share the width right of the row
 * labels, each row 24 px whatever the width (taller only for a reader's larger labels), 2 px of
 * the surface between them where they have the room, and the cell under a point clamped to the
 * grid.
 */

const at13 = (width: number) => ({ width, labelPx: 13 })

describe("heatGeometry", () => {
  it.each([360, 720, 1240])("keeps every cell inside a %i px drawing", (width) => {
    const grid = heatGeometry(at13(width), 7, 24, 40)
    const last = grid.cell({ row: 6, column: 23 })
    expect(grid.cell({ row: 0, column: 0 }).x).toBeGreaterThanOrEqual(40)
    expect(last.x + last.width).toBeLessThanOrEqual(width - RING_ROOM)
    expect(grid.foot).toBe(RING_ROOM + 7 * grid.rowStep)
  })

  it("keeps a row 24 px at any width, taller only where a reader's labels are", () => {
    for (const width of [360, 720, 1240]) {
      expect(heatGeometry(at13(width), 7, 24, 40).rowStep).toBe(24)
    }
    expect(rowStepOf(13)).toBe(24)
    expect(rowStepOf(16.25)).toBe(24)
    // A 32 px root, past Chrome's "Very large": the labels 26 px.
    expect(heatGeometry({ width: 360, labelPx: 26 }, 7, 53, 40).rowStep).toBe(30)
  })

  it("leaves 2 px between cells with room, 1 px in narrow ones and none in the narrowest", () => {
    const gap = (columns: number) => {
      const grid = heatGeometry(at13(400), 7, columns, 40)
      return grid.columnStep - grid.cell({ row: 0, column: 0 }).width
    }
    expect(gap(24)).toBe(2)
    expect(gap(53)).toBe(1)
    expect(gap(120)).toBe(0)
  })

  it("finds the cell under a point, clamped to the grid", () => {
    const grid = heatGeometry(at13(720), 7, 24, 40)
    const box = grid.cell({ row: 3, column: 5 })
    expect(grid.cellAt(box.x + 1, box.y + 1)).toEqual({ row: 3, column: 5 })
    expect(grid.cellAt(0, -50)).toEqual({ row: 0, column: 0 })
    expect(grid.cellAt(5000, 5000)).toEqual({ row: 6, column: 23 })
    expect(grid.columnCenter(0)).toBe(40 + grid.columnStep / 2)
  })

  it("lays out a grid without rows or columns as an empty one", () => {
    const grid = heatGeometry(at13(20), 0, 0, 40)
    expect(grid.foot).toBe(RING_ROOM)
    expect(grid.cell({ row: 0, column: 0 }).width).toBe(0)
    expect(grid.cellAt(10, 10)).toEqual({ row: 0, column: 0 })
  })
})

describe("the row labels", () => {
  it("take the widest label's room and the gap, at most 40 % of the width", () => {
    expect(rowGutter(["Mon", "Tue"], 720, 13)).toBe(textWidth("Mon") + 8)
    expect(rowGutter(["Order fulfilment across every warehouse"], 360, 13)).toBe(144 + 8)
    expect(rowGutter([], 360, 13)).toBe(8)
  })

  it("are cut short with an ellipsis where they outgrow it, and left out where no letter fits", () => {
    expect(cutLabel("  Mon ", 100, 13)).toBe("Mon")
    const cut = cutLabel("Order fulfilment", 60, 13)
    expect(cut).toMatch(/^Order.*…$/)
    expect(textWidth(cut)).toBeLessThanOrEqual(60)
    expect(cutLabel("Order fulfilment", 8, 13)).toBe("")
  })
})
