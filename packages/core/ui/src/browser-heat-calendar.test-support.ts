import type { HeatPage } from "./browser-heat-grid.test-support.js"
import { DAYS, FROM, TO } from "./components/charts/heat-calendar.test-support.js"

/**
 * The page of calendars `browser-heat-calendar.test.ts` paints in Chromium over the browser
 * bundle, 1300 px wide: 16 days of March 2026 in counts with a lower bound, an unknown day, a day
 * without a value and one past the range, 480 px wide, the same days of open incidents, and the
 * year 2026 at 360 px and at 1240 px, with the heat grid's probes of the roles and the system's
 * colours (`browser-heat-grid.test-support.ts`, whose reads of the cells it shares).
 */

const RANGE = `from: ${JSON.stringify(FROM)}, to: ${JSON.stringify(TO)}`

const PAGE_JS = `
import { HeatCalendar, createElement as h, createRoot } from "./pulse-ui.js"

const march = ${JSON.stringify(DAYS)}
const date = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
const year = Array.from({ length: 365 }, (_, i) => ({ date: date(i), value: i % 61 === 9 ? null : (i * 7) % 23 }))
const calendar = (id, props, width) =>
  h("div", { id, style: { width } }, h(HeatCalendar, { label: id, ...props }))
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)
const steps = [1, 2, 3, 4, 5]

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    calendar("march", { days: march, ${RANGE} }, "480px"),
    calendar("incidents", { days: march, ${RANGE}, kind: "incident" }, "480px"),
    calendar("narrow", { days: year, from: "2026-01-01", to: "2026-12-31" }, "360px"),
    calendar("wide", { days: year, from: "2026-01-01", to: "2026-12-31" }, "1240px"),
    ...steps.map((s) => probe("chart-" + s, { color: "var(--chart-" + s + ")" })),
    ...steps.map((s) => probe("chart-danger-" + s, { color: "var(--chart-danger-" + s + ")" })),
    probe("card", { color: "var(--card)" }),
    probe("border", { color: "var(--border)" }),
    probe("muted", { color: "var(--muted-foreground)" }),
    probe("canvas", { color: "Canvas" }),
    probe("canvastext", { color: "CanvasText" }),
    probe("highlight", { color: "Highlight" }),
  ),
)
`

/** The calendars' page for `openHeatPage`: ready once the wide year draws its weeks. */
export const CALENDARS: HeatPage = {
  js: PAGE_JS,
  ready: '#wide [role="group"] svg',
  width: 1300,
}
