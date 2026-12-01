import { useState, type KeyboardEvent, type PointerEvent } from "react"
import type { CellAt } from "./heat-layout.js"

/**
 * Where a reader is on a `HeatGrid`: the cell the tooltip shows. The grid is one tab stop, as a
 * chart's plot is, and the keys move over its cells as over a grid's (the arrow keys a cell at a
 * time, Home and End to the row's first and last, with Ctrl or Cmd to the grid's first and last):
 * a grid of 7 by 24 cells, or a year in weeks, as tab stops would take hundreds of presses to
 * pass, while a screen reader reads every cell in the table behind the grid. The calendar of #768
 * moves over its days the same way.
 */

/** The cell a grid starts on: its first, in reading order. */
const FIRST: CellAt = { row: 0, column: 0 }

type Move = (from: CellAt, last: CellAt, toGrid: boolean) => CellAt

const MOVES: Readonly<Record<string, Move>> = {
  ArrowLeft: (from) => ({ ...from, column: from.column - 1 }),
  ArrowRight: (from) => ({ ...from, column: from.column + 1 }),
  ArrowUp: (from) => ({ ...from, row: from.row - 1 }),
  ArrowDown: (from) => ({ ...from, row: from.row + 1 }),
  Home: (from, _, toGrid) => (toGrid ? FIRST : { ...from, column: 0 }),
  End: (from, last, toGrid) => (toGrid ? last : { ...from, column: last.column }),
}

/** A cell kept inside a grid whose last cell is `last`. */
const inside = (at: CellAt, last: CellAt): CellAt => ({
  row: Math.min(last.row, Math.max(0, at.row)),
  column: Math.min(last.column, Math.max(0, at.column)),
})

/**
 * The cell under the pointer (moved over or pressed, so a tap shows one and a swipe still scrolls
 * the page), or, with the grid focused, the one the keys move to (the first when focus arrives,
 * and again on the first key after Escape). Escape and leaving close it; a touch keeps it until the
 * next one. `cellAt` names the cell under a point of the grid's box.
 */
export function useActiveCell(
  rows: number,
  columns: number,
  cellAt: (x: number, y: number) => CellAt,
) {
  const [active, setActive] = useState<CellAt | null>(null)
  const any = rows > 0 && columns > 0
  const last = { row: rows - 1, column: columns - 1 }
  const current = active && active.row <= last.row && active.column <= last.column ? active : null
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const move = MOVES[event.key]
    if (move && any) {
      event.preventDefault()
      const toGrid = event.ctrlKey || event.metaKey
      setActive(current ? inside(move(current, last, toGrid), last) : FIRST)
    } else if (event.key === "Escape") {
      setActive(null)
    }
  }
  const onFocus = () => {
    if (any) setActive((at) => at ?? FIRST)
  }
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!any) return
    const box = event.currentTarget.getBoundingClientRect()
    setActive(cellAt(event.clientX - box.left, event.clientY - box.top))
  }
  const onPointerLeave = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return
    if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget) setActive(null)
  }
  const onBlur = () => setActive(null)
  return {
    active: current,
    handlers: {
      onKeyDown,
      onFocus,
      onBlur,
      onPointerDown: onPointerMove,
      onPointerMove,
      onPointerLeave,
    },
  }
}
