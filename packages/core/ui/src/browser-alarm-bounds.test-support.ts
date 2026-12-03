import type { HeatPage } from "./browser-heat-grid.test-support.js"

/**
 * The page where a page's alarm (`kind: "alarm"`, #768 slice 6) meets lower bounds (slice 17),
 * which `browser-alarm-bounds.test.ts` paints in Chromium over the browser bundle, once with the
 * red series and cells of `kind: "alarm"` and once of `kind: "incident"`, under the same labels, so
 * the two pages differ in nothing but the kind. Each chart on a card's surface: the alarm alone on
 * bars of 10 and 11 px (the cards' widths of `browser-chart-bound-bars.test-support.ts`), lower
 * bounds above zero and below, and on bars of 24 px whose bounds below zero hold their arrows; a
 * stack with the alarm bar beside it on bars of 10 and 11 px, the alarm's bounds above zero and
 * below; a line with the alarm's bounds; a heat grid and a calendar with a lower bound in each of
 * the five red bands. The legend of the line names its two series. Probes of the roles and the
 * system's colours the arrows paint in. Data only: the suite reads the page itself.
 */

/** Each card of the page: its id and its width (`null`: the page's). */
export const ALARM_BOUND_CARDS = [
  { id: "one-10", card: 147 },
  { id: "one-11", card: 157 },
  { id: "one-wide", card: 400 },
  { id: "stack-10", card: 157 },
  { id: "stack-11", card: 167 },
  { id: "line", card: null },
  { id: "grid", card: null },
  { id: "calendar", card: null },
] as const

const pageJs = (kind: "alarm" | "incident") => `
import { BarChart, HeatCalendar, HeatGrid, LineChart, createElement as h, createRoot } from "./pulse-ui.js"

const CARDS = ${JSON.stringify(Object.fromEntries(ALARM_BOUND_CARDS.map((c) => [c.id, c.card])))}
const late = { key: "late", label: "Late shipments", kind: ${JSON.stringify(kind)} }
const point = (i, values) => ({ key: "d" + i, label: String(i + 1), values })
// Eight days: lower bounds above zero and below, -30 the axis' foot, beside exact values.
const ONE = [{ atLeast: 30 }, { atLeast: -30 }, 12, { atLeast: 25 }, -8, { atLeast: -20 }, { atLeast: 6 }, { atLeast: -12 }]
  .map((late, i) => point(i, { late }))
const parts = [{ key: "completed", label: "Completed" }, { key: "cancelled", label: "Cancelled" }, late]
// Four stacks: wholes that are lower bounds by either part, the alarm's bounds, one below zero.
const STACKS = [
  [{ atLeast: 20 }, 10, { atLeast: 3 }], [15, { atLeast: 15 }, 2],
  [25, 5, { atLeast: -5 }], [10, { atLeast: 10 }, { atLeast: 30 }],
].map(([completed, cancelled, late], i) => point(i, { completed, cancelled, late }))
const LINE = [[40, 3], [52, { atLeast: 6 }], [47, 5], [{ atLeast: 55 }, 2], [44, { atLeast: 9 }], [50, 4]]
  .map(([shipped, late], i) => point(i, { shipped, late }))
// Five bands of five from 0: 20 to 25 the top (1), 15 to 19, 10 to 14, 5 to 9, 0 to 4 (5).
const VALUES = [25, 17, 12, 7, 0]
const BOUNDED = [25, 17, 12, 7, 1].map((atLeast) => ({ atLeast }))
const columns = VALUES.map((_, c) => ({ key: "c" + c, label: (c * 4) + ":00" }))
const rows = [VALUES, BOUNDED].map((cells, r) => ({
  key: "r" + r, label: ["Mon", "Tue"][r], values: Object.fromEntries(cells.map((v, c) => ["c" + c, v])),
}))
const days = [...VALUES, ...BOUNDED].map((value, i) => ({ date: "2026-03-" + (10 + i), value }))
const card = (id, child) => h("div", {
  id,
  style: { background: "var(--card)", padding: "8px", boxSizing: "border-box", ...(CARDS[id] ? { width: CARDS[id] + "px" } : {}) },
}, child)
const bars = (id, props) => card(id, h(BarChart, { label: "Late shipments per day", categoryLabel: "Day", ...props }))
const probe = (id, style) => h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", alignItems: "stretch", gap: "24px", padding: "16px" } },
    bars("one-10", { series: [late], points: ONE }),
    bars("one-11", { series: [late], points: ONE }),
    bars("one-wide", { series: [late], points: ONE }),
    bars("stack-10", { series: parts, points: STACKS, stack: { label: "Handled" } }),
    bars("stack-11", { series: parts, points: STACKS, stack: { label: "Handled" } }),
    card("line", h(LineChart, {
      label: "Shipped and late per day", categoryLabel: "Day", series: [{ key: "shipped", label: "Shipped" }, late], points: LINE,
    })),
    card("grid", h(HeatGrid, { label: "Late shipments per day and time", categoryLabel: "Day", columns, rows, kind: late.kind })),
    card("calendar", h(HeatCalendar, { label: "Late shipments per day", days, from: "2026-03-10", to: "2026-03-19", kind: late.kind })),
    ...["foreground", "card", "danger", "chart-1", "chart-2"].map((role) => probe(role, { color: "var(--" + role + ")" })),
    probe("canvas", { color: "Canvas" }),
    probe("canvastext", { color: "CanvasText" }),
    probe("highlight", { color: "Highlight" }),
    probe("graytext", { color: "GrayText" }),
  ),
)
`

/** The page with the red series and cells of `kind`, `width` px wide. */
export const alarmBoundsPage = (kind: "alarm" | "incident", width: number): HeatPage => ({
  js: pageJs(kind),
  ready: '#calendar [role="group"] svg',
  width,
})
