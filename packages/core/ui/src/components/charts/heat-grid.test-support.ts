import type { ChartPoint, HeatGridColumn } from "../../format/chart-types.js"

/**
 * The grid `heat-grid.test.tsx` and `heat-grid-keys.test.tsx` draw: three weekdays by four
 * quarters of the day, counts from 0 to 12 (the bands 0–4, 5–9 and 10–12), a lower bound at the
 * top, an unknown value and a missing key.
 */

export const COLUMNS: HeatGridColumn[] = [
  { key: "night", label: "0:00", description: "0:00 to 6:00" },
  { key: "morning", label: "6:00", description: "6:00 to 12:00" },
  { key: "noon", label: "12:00", description: "12:00 to 18:00" },
  { key: "evening", label: "18:00", description: "18:00 to 24:00" },
]

export const ROWS: ChartPoint[] = [
  {
    key: "mon",
    label: "Mon",
    description: "Monday",
    values: { night: 0, morning: 3, noon: 12, evening: 7 },
  },
  {
    key: "tue",
    label: "Tue",
    description: "Tuesday",
    values: { night: null, morning: { atLeast: 12 }, noon: 9 },
  },
  {
    key: "wed",
    label: "Wed",
    description: "Wednesday",
    values: { night: 1, morning: 5, noon: 10, evening: 4 },
  },
]

/** The cells a grid draws, in reading order (its legend's keys left out). */
export const cellsOf = (container: HTMLElement) => [
  ...container.querySelectorAll<SVGElement>('[role="group"] [data-slot="heat-cell"]'),
]

/** A cell's box: its own rect, or its band's rect where it carries a mark too. */
export const boxOf = (cell: SVGElement) =>
  cell.tagName === "rect" ? cell : (cell.querySelector("rect") ?? cell)
