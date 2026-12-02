import type { HeatCalendarDay } from "../../format/chart-types.js"

/**
 * The calendar `heat-calendar.test.tsx` and `heat-calendar-keys.test.tsx` draw: 16 days from
 * Tuesday 2026-03-10 to Wednesday 2026-03-25 in counts from 0 to 12 (the bands 0–4, 5–9 and
 * 10–12), a lower bound on Saturday the 14th, an unknown value on the 15th, no value at all on
 * the 16th, and a day after the range that is left out. Three weeks in either locale: Sunday the
 * 8th to Saturday the 28th in `en`, Monday the 9th to Sunday the 29th in `de`.
 */

export const FROM = "2026-03-10"
export const TO = "2026-03-25"

export const DAYS: HeatCalendarDay[] = [
  { date: "2026-03-10", value: 0 },
  { date: "2026-03-11", value: 3 },
  { date: "2026-03-12", value: 12 },
  { date: "2026-03-13", value: 7 },
  { date: "2026-03-14", value: { atLeast: 12 } },
  { date: "2026-03-15", value: null },
  { date: "2026-03-17", value: 1 },
  { date: "2026-03-18", value: 5 },
  { date: "2026-03-19", value: 10 },
  { date: "2026-03-20", value: 4 },
  { date: "2026-03-21", value: 2 },
  { date: "2026-03-22", value: 6 },
  { date: "2026-03-23", value: 11 },
  { date: "2026-03-24", value: 8 },
  { date: "2026-03-25", value: 9 },
  { date: "2026-03-30", value: 99 },
]

/** Each day's band from the 10th to the 25th, as the cells draw them in date order. */
export const BANDS = [
  ...["5", "5", "1", "3", "1", "unknown", "unknown"],
  ...["5", "3", "1", "5", "5", "3", "1", "3", "3"],
]

/** A year of days, 2026, each counting `(i * 7) % 23`, for the narrow and wide plots. */
export const YEAR: HeatCalendarDay[] = Array.from({ length: 365 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  value: (i * 7) % 23,
}))

/** The cells a calendar draws in date order (its legend's and tooltip's keys left out). */
export const cellsOf = (container: HTMLElement) => [
  ...container.querySelectorAll<SVGElement>('[role="group"] [data-slot="heat-cell"]'),
]

/** A cell's box: its own rect, or its band's rect where it carries a mark too. */
export const boxOf = (cell: SVGElement) =>
  cell.tagName === "rect" ? cell : (cell.querySelector("rect") ?? cell)

/** The box of the day at `index` in date order (the last at -1); a test fails without it. */
export function dayBox(container: HTMLElement, index: number): SVGElement {
  const cell = cellsOf(container).at(index)
  if (!cell) throw new Error(`no day at ${String(index)}`)
  return boxOf(cell)
}

/** An element a test needs; it fails without it. */
export function present<T extends Element>(element: T | null | undefined, what: string): T {
  if (!element) throw new Error(`no ${what}`)
  return element
}

/** A number attribute of an element. */
export const num = (element: Element, name: string) => Number(element.getAttribute(name))
