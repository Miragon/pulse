import type { CSSProperties } from "react"
import { textWidth } from "./chart-layout.js"

/**
 * The geometry of a `HeatGrid` in CSS pixels at the width its container measured: the gutter for
 * the row labels, each cell's box, the cell under a pointer and where a cell's tooltip stands.
 * Pure, so it is tested at 360, 720 and 1240 px without a browser; a `HeatCalendar` lays its
 * weeks out on the same cells.
 */

/** The room the active cell's 2 px ring takes past the cells at the grid's top and right. */
export const RING_ROOM = 2
/** A row's height at the labels' 13 px: a cell's 22 px and the 2 px between two rows. */
const ROW = 24
/** A row's least above its label's size, so the row labels never touch at a larger font. */
const ROW_AIR = 4
/** The most of the width the row labels take; a longer label is cut short (the table has it). */
const GUTTER_SHARE = 0.4
/** Between the row labels and the cells. */
export const GUTTER_GAP = 8

/** A cell's box: its top left corner and its size, the gap to its neighbours left out. */
export interface CellBox {
  x: number
  y: number
  width: number
  height: number
}

/** A cell by its row (from the top) and its column (from the left). */
export interface CellAt {
  row: number
  column: number
}

/** The grid laid out: its cells from `left` and `top` in steps of a column and a row. */
export interface HeatGeometry {
  left: number
  top: number
  columnStep: number
  rowStep: number
  /** The cells' foot: the grid's height without the column labels under it. */
  foot: number
  cell: (at: CellAt) => CellBox
  /** The cell under a point of the drawing, clamped to the grid. */
  cellAt: (x: number, y: number) => CellAt
  columnCenter: (column: number) => number
}

/**
 * A row's height at the labels' size `labelPx`: 24 px, more where a reader's font setting makes
 * the labels taller. It never follows the width, so the grid's height is known before the width is
 * measured and nothing jumps once it draws.
 */
export function rowStepOf(labelPx: number): number {
  return Math.max(ROW, Math.ceil(labelPx) + ROW_AIR)
}

/**
 * The surface between two cells: 2 px where a cell has the room, 1 px in a narrow one, none in
 * one too narrow for it, as between the bars of a group.
 */
const gapOf = (step: number): number => (step >= 12 ? 2 : step >= 6 ? 1 : 0)

/**
 * The cells of `rows` by `columns` between the gutter `left` and the width `width`: as wide as
 * the columns share, a row's height ({@link rowStepOf}) tall.
 */
export function heatGeometry(
  size: { width: number; labelPx: number },
  rows: number,
  columns: number,
  left: number,
): HeatGeometry {
  const columnStep = Math.max(0, size.width - RING_ROOM - left) / Math.max(1, columns)
  const rowStep = rowStepOf(size.labelPx)
  const gap = gapOf(columnStep)
  const top = RING_ROOM
  const clamp = (n: number, count: number) => Math.min(Math.max(0, count - 1), Math.max(0, n))
  return {
    left,
    top,
    columnStep,
    rowStep,
    foot: top + Math.max(0, rows) * rowStep,
    cell: ({ row, column }) => ({
      x: left + column * columnStep + gap / 2,
      y: top + row * rowStep + gap / 2,
      width: Math.max(0, columnStep - gap),
      height: Math.max(0, rowStep - gap),
    }),
    cellAt: (x, y) => ({
      row: clamp(Math.floor((y - top) / rowStep), rows),
      column: clamp(Math.floor((x - left) / (columnStep || 1)), columns),
    }),
    columnCenter: (column) => left + (column + 0.5) * columnStep,
  }
}

/**
 * The gutter the row labels take on the left at `width`: the widest label at the labels' size and
 * the gap to the cells, at most 40 % of the width.
 */
export function rowGutter(labels: readonly string[], width: number, labelPx: number): number {
  const widest = Math.max(0, ...labels.map((label) => textWidth(label, labelPx)))
  return Math.min(widest, Math.floor(width * GUTTER_SHARE)) + GUTTER_GAP
}

/**
 * Where a cell's tooltip stands: beside the cell `box` on the side of the drawing `width` wide
 * with more room, under the cell in the grid's upper half (`below`) and over it in the lower, the
 * drawing `total` high, so it never covers the cell or runs past a 360 px view.
 */
export function tooltipPlace(
  box: CellBox,
  width: number,
  total: number,
  below: boolean,
): CSSProperties {
  const x = box.x + box.width / 2
  const side = x <= width / 2 ? { left: x + 8 } : { right: width - x + 8 }
  return { ...side, ...(below ? { top: box.y + box.height + 4 } : { bottom: total - box.y + 4 }) }
}

/** A row label in at most `room` px: whole, else cut short with an ellipsis, else nothing. */
export function cutLabel(label: string, room: number, labelPx: number): string {
  const chars = Array.from(label.trim())
  if (textWidth(chars.join(""), labelPx) <= room) return chars.join("")
  for (let n = chars.length - 1; n > 0; n -= 1) {
    const cut = `${chars.slice(0, n).join("").trimEnd()}…`
    if (textWidth(cut, labelPx) <= room) return cut
  }
  return ""
}
