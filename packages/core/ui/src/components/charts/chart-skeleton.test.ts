import { describe, expect, it } from "vitest"
import { chartSkeletonHeight, heatGridSkeletonHeight, type ChartSeries } from "../../index.js"
import { PLOT_TOP } from "./chart-layout.js"
import { POINT_AXIS } from "./chart-parts.js"

const STARTED: ChartSeries = { key: "started", label: "Started" }
const ENDED: ChartSeries = { key: "ended", label: "Ended" }
const INCIDENTS: ChartSeries = { key: "incidents", label: "Open incidents", kind: "incident" }

/**
 * A chart's room while its first read runs: what the chart takes once it draws (the browser
 * measures the drawn chart against it, browser-chart-room.test.ts), so nothing jumps. It takes
 * the series array the chart's `series` takes, so a page hands both the same list.
 */
describe("chartSkeletonHeight", () => {
  it("is the plot of 160 px with the top label's room and the point axis for one series", () => {
    expect(chartSkeletonHeight({ series: [STARTED] })).toBe(PLOT_TOP + 160 + POINT_AXIS)
    expect(chartSkeletonHeight({ series: [STARTED] })).toBe(194)
    expect(chartSkeletonHeight({ series: [] })).toBe(194)
  })

  it("adds the legend's line and its gap from two series on, rounded up to whole pixels", () => {
    const two = [STARTED, ENDED] as const
    expect(chartSkeletonHeight({ series: two })).toBe(222)
    expect(chartSkeletonHeight({ series: two })).toBeGreaterThan(
      chartSkeletonHeight({ series: two.slice(0, 1) }),
    )
    expect(chartSkeletonHeight({ series: [STARTED, INCIDENTS] })).toBe(222)
    expect(chartSkeletonHeight({ series: [STARTED, ENDED, INCIDENTS] })).toBe(222)
  })

  it("follows the plot's height the chart gets", () => {
    expect(chartSkeletonHeight({ series: [STARTED], height: 240 })).toBe(274)
    expect(chartSkeletonHeight({ series: [STARTED, ENDED], height: 96 })).toBe(158)
  })
})

/**
 * A heat grid's room: its legend's line, its rows of 24 px with the active cell's ring above them
 * and the column labels under them, whatever its width (browser-chart-room.test.ts measures it).
 */
describe("heatGridSkeletonHeight", () => {
  it("is the legend, a row of 24 px each, the ring's room and the column labels", () => {
    expect(heatGridSkeletonHeight({ rows: 7 })).toBe(
      Math.ceil(13 * 1.5 + 8 + 2 + 7 * 24 + POINT_AXIS),
    )
    expect(heatGridSkeletonHeight({ rows: 7 })).toBe(222)
    expect(heatGridSkeletonHeight({ rows: 8 }) - heatGridSkeletonHeight({ rows: 7 })).toBe(24)
  })

  it("draws no legend for a grid without rows", () => {
    expect(heatGridSkeletonHeight({ rows: 0 })).toBe(2 + POINT_AXIS)
    expect(heatGridSkeletonHeight({ rows: -3 })).toBe(2 + POINT_AXIS)
  })
})
