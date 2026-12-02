import type { HeatPage } from "./browser-heat-grid.test-support.js"

/**
 * The page of a page's own alarm (owner decision K3 of #768) that `browser-page-alarm.test.ts`
 * paints in Chromium over the browser bundle: every surface of it in a section of its own, named
 * by `data-shot` (a figure and a badge of each tone, each beside an engine situation of its tone, a
 * state label narrow, wide and always with its words, a bar chart and a line chart with the alarm
 * beside a ramp series, a stack with the alarm bar beside it, a heat grid and a calendar of the
 * alarm), and probes of the roles and the system's colours they must paint in. Data only, so coverage counts no reader here that runs in the browser: the suite
 * reads the page itself.
 */

const PAGE_JS = `
import {
  AlarmLabel, BarChart, CountBadge, CountFigure, HeatCalendar, HeatGrid, LineChart, StateLabel,
  createElement as h, createRoot,
} from "./pulse-ui.js"

const late = { tone: "warning", label: "Past the delivery date" }
const breached = { tone: "danger", label: "SLA breached" }
const days = Array.from({ length: 14 }, (_, i) => ({
  key: "d" + i, label: "Nov " + (i + 10),
  values: { shipped: 30 + (i % 5) * 6, returned: 4 + (i % 3) * 3, late: [3, 0, 5, 2, 8, 1, 4][i % 7] },
}))
const shipped = { key: "shipped", label: "Shipped" }
const returned = { key: "returned", label: "Returned" }
const lateSeries = { key: "late", label: "Late shipments", kind: "alarm" }
const shifts = ["6:00", "10:00", "14:00", "18:00"].map((label, i) => ({ key: "s" + i, label }))
const depots = ["North", "South", "East", "West"].map((label, r) => ({
  key: label, label, values: Object.fromEntries(shifts.map((s, c) => [s.key, (r * 5 + c * 3) % 13])),
}))
depots[1].values.s2 = null
const march = Array.from({ length: 70 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 1, 2 + i)).toISOString().slice(0, 10), value: (i * 7) % 11,
}))
const surface = (shot, style, ...children) =>
  h("section", { id: shot, "data-shot": shot, style: { padding: "8px", ...style } }, ...children)
const row = (...children) =>
  h("div", { style: { display: "flex", gap: "24px", alignItems: "baseline", flexWrap: "wrap" } }, ...children)
const probe = (id, style) => h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "16px", padding: "16px", background: "var(--card)" } },
    surface("count-figure", {}, row(
      h("span", { id: "figure-danger" }, h(CountFigure, { alarm: breached }, "4")),
      h("span", { id: "figure-warning" }, h(CountFigure, { alarm: late }, "12")),
    )),
    surface("count-badge", {}, row(
      h("span", { id: "badge-danger" }, h(CountBadge, { count: 4, label: "4 contracts", alarm: breached })),
      h("span", { id: "badge-warning" },
        h(CountBadge, { count: 12, label: "12 shipments", alarm: late, onClick: () => {} })),
    )),
    surface("beside-situations", { display: "flex", flexDirection: "column", gap: "12px" }, row(
      h("span", { id: "situation-figure-danger" },
        h(CountFigure, { situation: "openIncident", label: "Has open incidents" }, "3")),
      h("span", { id: "alarm-figure-danger" }, h(CountFigure, { alarm: breached }, "4")),
      h("span", { id: "situation-figure-warning" },
        h(CountFigure, { situation: "jobWithRetriesLeft", label: "Retries left" }, "2")),
      h("span", { id: "alarm-figure-warning" }, h(CountFigure, { alarm: late }, "12")),
    ), row(
      h("span", { id: "situation-badge-danger" },
        h(CountBadge, { count: 3, label: "3 open incidents", situation: "openIncident" })),
      h("span", { id: "alarm-badge-danger" }, h(CountBadge, { count: 4, label: "4 contracts", alarm: breached })),
      h("span", { id: "situation-badge-warning" },
        h(CountBadge, { count: 2, label: "2 jobs with retries left", situation: "jobWithRetriesLeft" })),
      h("span", { id: "alarm-badge-warning" }, h(CountBadge, { count: 12, label: "12 shipments", alarm: late })),
    ), row(
      h(StateLabel, { state: "incident" }),
      h(AlarmLabel, { alarm: breached }),
      h(AlarmLabel, { alarm: late }),
    )),
    surface("alarm-label-narrow", { width: "300px", containerType: "inline-size" }, row(
      h(AlarmLabel, { alarm: breached, iconOnlyBelow: "sm" }),
      h(AlarmLabel, { alarm: late, iconOnlyBelow: "sm" }),
    )),
    surface("alarm-label-wide", { width: "480px", maxWidth: "100%", containerType: "inline-size" }, row(
      h(AlarmLabel, { alarm: breached, iconOnlyBelow: "sm" }),
      h(AlarmLabel, { alarm: late, iconOnlyBelow: "sm" }),
    )),
    surface("alarm-label-words", { maxWidth: "100%", containerType: "inline-size" }, row(
      h(AlarmLabel, { alarm: breached }),
      h(AlarmLabel, { alarm: late }),
    )),
    surface("bar-chart", {}, h(BarChart, {
      label: "Shipped and late per day", categoryLabel: "Day", series: [shipped, lateSeries], points: days,
    })),
    surface("line-chart", {}, h(LineChart, {
      label: "Shipped and late per day", categoryLabel: "Day", series: [shipped, lateSeries], points: days,
    })),
    surface("stacked-bar-chart", {}, h(BarChart, {
      label: "Handled and late per day", categoryLabel: "Day", series: [shipped, returned, lateSeries],
      points: days.slice(0, 7), stack: { label: "Handled" },
    })),
    surface("heat-grid", {}, h(HeatGrid, {
      label: "Late shipments per depot and shift", categoryLabel: "Depot", columns: shifts, rows: depots,
      kind: "alarm",
    })),
    surface("heat-calendar", {}, h(HeatCalendar, {
      label: "Late shipments per day", days: march, kind: "alarm",
    })),
    h("div", { id: "probes" },
      ...["danger", "warning", "foreground", "raised", "border", "card", "chart-1"].map((role) =>
        probe(role, { color: "var(--" + role + ")" })),
      ...[1, 2, 3, 4, 5].map((s) => probe("chart-danger-" + s, { color: "var(--chart-danger-" + s + ")" })),
      probe("canvas", { color: "Canvas" }),
      probe("canvastext", { color: "CanvasText" }),
      probe("highlight", { color: "Highlight" }),
    ),
  ),
)
`

/** The page of the alarm's surfaces, at 720 px until a test sets another width. */
export const ALARM_PAGE: HeatPage = {
  js: PAGE_JS,
  ready: '#heat-calendar [role="group"] svg',
  width: 720,
}

/** Every surface's name, as its section's `data-shot` gives it, in the page's order. */
export const SURFACES = [
  "count-figure",
  "count-badge",
  "beside-situations",
  "alarm-label-narrow",
  "alarm-label-wide",
  "alarm-label-words",
  "bar-chart",
  "line-chart",
  "stacked-bar-chart",
  "heat-grid",
  "heat-calendar",
] as const
