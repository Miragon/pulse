import { useState, type KeyboardEvent, type PointerEvent } from "react"
import type { CellAt } from "./heat-layout.js"

/**
 * Where a reader is on a `HeatGrid` or a `HeatCalendar`: the cell the tooltip shows. Each is one
 * tab stop, as a chart's plot is, and the keys move over its cells as over a grid's (the arrow
 * keys a cell at a time, Home and End to the row's first and last, with Ctrl or Cmd to the first
 * and last of all): a grid of 7 by 24 cells, or a year in weeks, as tab stops would take hundreds
 * of presses to pass, while a screen reader reads every cell in the table behind it. A calendar
 * walks its days on the same keys ({@link CellPath}).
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
 * The cells a reader moves over and how: the one focus arrives on (`null` where there is none),
 * the one a key reaches from another (`toGrid` with Ctrl or Cmd; `undefined` for a key that moves
 * nothing) and whether a cell is still one of them once the data changed under it.
 */
export interface CellPath {
  start: CellAt | null
  move: (from: CellAt, key: string, toGrid: boolean) => CellAt | undefined
  holds: (at: CellAt) => boolean
}

/** A grid's path over its `rows` by `columns`: every cell, a key past an edge stopping at it. */
export function gridPath(rows: number, columns: number): CellPath {
  const last = { row: rows - 1, column: columns - 1 }
  return {
    start: rows > 0 && columns > 0 ? FIRST : null,
    move: (from, key, toGrid) => {
      const move = MOVES[key]
      return move && inside(move(from, last, toGrid), last)
    },
    holds: (at) => at.row <= last.row && at.column <= last.column,
  }
}

/**
 * The cell under the pointer (moved over or pressed, so a tap shows one and a swipe still scrolls
 * the page), or, with the grid focused, the one the keys move to along `path` (its start when
 * focus arrives, and again on the first key after Escape). Escape and leaving close it; a touch
 * keeps it until the next one. `cellAt` names the cell under a point of the grid's box, `null`
 * where none is.
 */
export function useActiveCell(path: CellPath, cellAt: (x: number, y: number) => CellAt | null) {
  const [active, setActive] = useState<CellAt | null>(null)
  const { start } = path
  const current = active && path.holds(active) ? active : null
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const to = start && path.move(current ?? start, event.key, event.ctrlKey || event.metaKey)
    if (to) {
      event.preventDefault()
      setActive(current ? to : start)
    } else if (event.key === "Escape") {
      setActive(null)
    }
  }
  const onFocus = () => {
    if (start) setActive((at) => at ?? start)
  }
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!start) return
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
