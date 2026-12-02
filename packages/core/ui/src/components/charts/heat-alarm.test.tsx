// @vitest-environment happy-dom
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { userFacingTexts } from "../../render-scan.js"
import { HeatCalendar } from "./HeatCalendar.js"
import { HeatGrid } from "./HeatGrid.js"
import { heatRampOf } from "./heat-bands.js"
import { DAYS, FROM, TO } from "./heat-calendar.test-support.js"
import { boxOf, cellsOf, COLUMNS, ROWS } from "./heat-grid.test-support.js"

/**
 * A grid and a calendar of the page's own alarm (`kind: "alarm"`, owner decisions K3 and K7 of
 * #768, its red bands decided on 2026-12-02): they take the red bands an incident grid takes,
 * counts only, and what they say names the page's words, never incidents. The red bands' paint in each mode is
 * `browser-page-alarm.test.ts`'s.
 */

let width = 720

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 720
})

const fills = (container: HTMLElement) =>
  cellsOf(container)
    .filter((cell) => cell.dataset.band !== "unknown")
    .map((cell) => boxOf(cell).getAttribute("fill"))

const grid = (props: object = {}) => (
  <HeatGrid
    label="Late shipments per day and time"
    categoryLabel="Day"
    columns={COLUMNS}
    rows={ROWS}
    kind="alarm"
    {...props}
  />
)
const calendar = (props: object = {}) => (
  <HeatCalendar
    label="Late shipments per day"
    days={DAYS}
    from={FROM}
    to={TO}
    kind="alarm"
    {...props}
  />
)

/** What a reader meets in the markup, in a locale: its text and its text attributes. */
const said = (element: ReactElement, locale: string) =>
  userFacingTexts(renderToStaticMarkup(<LocaleProvider locale={locale}>{element}</LocaleProvider>))
    .map((text) => text.value)
    .join(" | ")

describe("the red bands of the page's alarm", () => {
  it("are a grid of the page's alarm's ramp, counts only, as a grid of incidents' is", () => {
    expect(heatRampOf("Late shipments", "alarm", "count")).toBe("red")
    expect(heatRampOf("Late shipments", "alarm", "count")).toBe(
      heatRampOf("Open incidents", "incident", "count"),
    )
  })

  it.each([
    ["HeatGrid", undefined],
    ["HeatCalendar", "HeatCalendar"],
  ] as const)(
    "refuse a %s of the alarm in a unit other than counts, in the alarm's words",
    (chart, name) => {
      expect(() => heatRampOf("Delay", "alarm", "duration", name)).toThrow(
        new RangeError(
          `A ${chart} of kind "alarm" counts what the page alarms on: its unit is "count", never "duration".`,
        ),
      )
    },
  )

  it("fill a grid's cells, each in its band's step of --chart-danger", () => {
    const { container } = render(grid())
    const red = fills(container)
    expect(red.length).toBeGreaterThan(0)
    for (const fill of red) expect(fill).toMatch(/^var\(--chart-danger-[1-5]\)$/)
    const { container: incidents } = render(grid({ kind: "incident" }))
    expect(fills(incidents)).toEqual(red)
  })

  it("fill a calendar's days as they fill a calendar of incidents", () => {
    const { container } = render(calendar())
    const red = fills(container)
    expect(red.length).toBeGreaterThan(0)
    for (const fill of red) expect(fill).toMatch(/^var\(--chart-danger-[1-5]\)$/)
    const { container: incidents } = render(calendar({ kind: "incident" }))
    expect(fills(incidents)).toEqual(red)
  })

  it("throw for a grid or a calendar of the alarm in durations", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(() => render(grid({ unit: "duration" }))).toThrow(/counts what the page alarms on/)
    expect(() => render(calendar({ unit: "percent" }))).toThrow(/^A HeatCalendar of kind "alarm"/)
  })

  it.each(["en", "de"])("say the page's words and no incident in %s", (locale) => {
    for (const element of [grid(), calendar()]) {
      const texts = said(element, locale)
      expect(texts).toContain("Late shipments")
      expect(texts).not.toMatch(/incident/i)
    }
  })
})
