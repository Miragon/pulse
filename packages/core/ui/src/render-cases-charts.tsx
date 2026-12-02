import {
  BarChart,
  ChartGroup,
  HeatCalendar,
  HeatGrid,
  LineChart,
  MeterRows,
  Sparkline,
  type ChartPoint,
  type HeatCalendarDay,
  type HeatGridColumn,
} from "./index.js"
import type { RenderCase } from "./render-cases-primitives.js"

/**
 * SSR render cases for the charts, aggregated by `render-cases.tsx`. A server render measures no
 * width, so it draws the frame, the legend and the table, the words a reader meets first; the
 * drawing at a width is `components/charts/charts.test.tsx`'s.
 */

const DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { started: 12, ended: 9 } },
  { key: "d2", label: "Nov 23", values: { started: { atLeast: 2000 }, ended: null } },
  { key: "d3", label: "Nov 24", values: { started: 7, ended: 11, incidents: 2 } },
]

/**
 * Ended instances per day in two disjoint parts, completed and cancelled (an instance ends one way
 * only), with a lower bound and an unknown part among them, and open incidents beside them.
 */
const ENDED_DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { completed: 12, cancelled: 3 } },
  { key: "d2", label: "Nov 23", values: { completed: { atLeast: 2000 }, cancelled: null } },
  { key: "d3", label: "Nov 24", values: { completed: 7, cancelled: 4, incidents: 2 } },
]

/** A difference per day: above zero, below it, a lower bound of a negative value, unknown. */
const NET_DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { net: 40 } },
  { key: "d2", label: "Nov 23", values: { net: -25 } },
  { key: "d3", label: "Nov 24", values: { net: { atLeast: -10 } } },
  { key: "d4", label: "Nov 25", values: { net: null } },
]
const NET = [{ key: "net", label: "Net change" }]
/** A second region's differences on the same days, for small multiples on one value axis. */
const SOUTH_DAYS: ChartPoint[] = NET_DAYS.map((day, i) => ({
  ...day,
  values: { net: [120, 15, -40, 8][i] ?? null },
}))

/**
 * A number of the page's own: money, a lower bound of it and an unknown value among it. Euros,
 * since a symbol holds no letter the German scan would read as English where a test sets no
 * format locale (a duration's `3m 7s` would).
 */
const EUR = { number: { style: "currency", currency: "EUR" } } as const

/** A heat grid's columns and rows: a lower bound at the top, an unknown value, a missing key. */
const QUARTERS: HeatGridColumn[] = [
  { key: "night", label: "0:00", description: "0:00 to 6:00" },
  { key: "morning", label: "6:00", description: "6:00 to 12:00" },
  { key: "noon", label: "12:00", description: "12:00 to 18:00" },
]
const WEEKDAYS: ChartPoint[] = [
  { key: "mon", label: "Mon", description: "Monday", values: { night: 0, morning: 3, noon: 12 } },
  { key: "tue", label: "Tue", description: "Tuesday", values: { night: null, morning: 9 } },
  { key: "wed", label: "Wed", values: { night: 1, morning: { atLeast: 12 }, noon: 4 } },
]

/** A calendar's days: a lower bound, an unknown value, a day without a value, one past the range. */
const MARCH: HeatCalendarDay[] = [
  { date: "2026-03-10", value: 0 },
  { date: "2026-03-11", value: 9 },
  { date: "2026-03-12", value: { atLeast: 12 } },
  { date: "2026-03-13", value: null },
  { date: "2026-03-15", value: 4 },
  { date: "2026-03-30", value: 7 },
]

export const CHART_RENDER_CASES: RenderCase[] = [
  {
    name: "BarChart in euros",
    marker: "RC:BarChartEuros",
    render: () => (
      <BarChart
        label="RC:BarChartEuros"
        categoryLabel="Day"
        unit={EUR}
        series={NET}
        points={NET_DAYS}
      />
    ),
  },
  {
    name: "BarChart with a limit in euros",
    marker: "RC:BarChartLimit",
    render: () => (
      <BarChart
        label="RC:BarChartLimit"
        categoryLabel="Day"
        unit={EUR}
        series={NET}
        points={NET_DAYS}
        references={[{ value: 30, label: "Limit" }]}
      />
    ),
  },
  {
    name: "LineChart with a target",
    marker: "RC:LineChartTarget",
    render: () => (
      <LineChart
        label="RC:LineChartTarget"
        categoryLabel="Day"
        series={[{ key: "started", label: "Started" }]}
        points={DAYS}
        references={[{ value: 10, label: "Target" }]}
      />
    ),
  },
  {
    name: "MeterRows in euros",
    marker: "RC:MeterRowsEuros",
    render: () => (
      <MeterRows
        label="Revenue per region"
        unit={EUR}
        rows={[
          { key: "north", label: "RC:MeterRowsEuros", value: 1250.5 },
          { key: "south", label: "South", value: { atLeast: 980 } },
          { key: "west", label: "West", value: null },
        ]}
      />
    ),
  },
  {
    name: "BarChart",
    marker: "RC:BarChart",
    render: () => (
      <BarChart
        label="RC:BarChart"
        categoryLabel="Day"
        series={[
          { key: "started", label: "Started" },
          { key: "ended", label: "Ended" },
          { key: "incidents", label: "Incidents", kind: "incident" },
        ]}
        points={DAYS}
      />
    ),
  },
  {
    name: "BarChart stacked",
    marker: "RC:BarChartStacked",
    render: () => (
      <BarChart
        label="RC:BarChartStacked"
        categoryLabel="Day"
        series={[
          { key: "completed", label: "Completed" },
          { key: "cancelled", label: "Cancelled" },
          { key: "incidents", label: "Incidents", kind: "incident" },
        ]}
        points={ENDED_DAYS}
        stack={{ label: "Ended" }}
      />
    ),
  },
  {
    name: "LineChart",
    marker: "RC:LineChart",
    render: () => (
      <LineChart
        label="RC:LineChart"
        categoryLabel="Day"
        series={[
          { key: "started", label: "Started" },
          { key: "ended", label: "Ended" },
        ]}
        points={DAYS}
      />
    ),
  },
  {
    name: "Sparkline",
    marker: "RC:Sparkline",
    render: () => (
      <Sparkline
        label="RC:Sparkline"
        categoryLabel="Day"
        points={[
          { key: "d1", label: "Nov 22", value: 12 },
          { key: "d2", label: "Nov 23", value: null },
          { key: "d3", label: "Nov 24", value: 7 },
        ]}
      />
    ),
  },
  {
    name: "BarChart below zero",
    marker: "RC:BarChartBelowZero",
    render: () => (
      <BarChart label="RC:BarChartBelowZero" categoryLabel="Day" series={NET} points={NET_DAYS} />
    ),
  },
  {
    name: "LineChart across zero",
    marker: "RC:LineChartAcrossZero",
    render: () => (
      <LineChart
        label="RC:LineChartAcrossZero"
        categoryLabel="Day"
        series={NET}
        points={NET_DAYS}
      />
    ),
  },
  {
    name: "Sparkline below zero",
    marker: "RC:SparklineBelowZero",
    render: () => (
      <Sparkline
        label="RC:SparklineBelowZero"
        categoryLabel="Day"
        points={NET_DAYS.map((day) => ({ key: day.key, label: day.label, value: day.values.net }))}
      />
    ),
  },
  {
    name: "MeterRows",
    marker: "RC:MeterRows",
    render: () => (
      <MeterRows
        label="Outcomes of the last 14 days"
        rows={[
          { key: "approved", label: "RC:MeterRows", value: 312 },
          { key: "rejected", label: "Rejected", value: { atLeast: 40 } },
          { key: "escalated", label: "Escalated", value: null },
          { key: "incidents", label: "Open incidents", value: 3, kind: "incident" },
        ]}
      />
    ),
  },
  {
    name: "HeatGrid",
    marker: "RC:HeatGrid",
    render: () => (
      <HeatGrid label="RC:HeatGrid" categoryLabel="Day" columns={QUARTERS} rows={WEEKDAYS} />
    ),
  },
  {
    name: "HeatGrid of incidents",
    marker: "RC:HeatGridIncidents",
    render: () => (
      <HeatGrid
        label="RC:HeatGridIncidents"
        categoryLabel="Day"
        kind="incident"
        columns={QUARTERS}
        rows={WEEKDAYS}
      />
    ),
  },
  {
    name: "HeatCalendar",
    marker: "RC:HeatCalendar",
    render: () => (
      <HeatCalendar label="RC:HeatCalendar" days={MARCH} from="2026-03-10" to="2026-03-16" />
    ),
  },
  {
    name: "HeatCalendar of incidents",
    marker: "RC:HeatCalendarIncidents",
    render: () => <HeatCalendar label="RC:HeatCalendarIncidents" kind="incident" days={MARCH} />,
  },
  {
    name: "MeterRows below zero",
    marker: "RC:MeterRowsBelowZero",
    render: () => (
      <MeterRows
        label="Balance per account"
        rows={[
          { key: "approved", label: "RC:MeterRowsBelowZero", value: 12 },
          { key: "refunded", label: "Refunded", value: -2 },
          { key: "rounded", label: "Rounded", value: -0 },
        ]}
      />
    ),
  },
  {
    name: "ChartGroup",
    marker: "RC:ChartGroup",
    render: () => (
      <ChartGroup label="RC:ChartGroup" columns={2}>
        <BarChart label="North" categoryLabel="Day" series={NET} points={NET_DAYS} />
        <BarChart label="South" categoryLabel="Day" series={NET} points={SOUTH_DAYS} />
        <LineChart label="Revenue" categoryLabel="Day" unit={EUR} series={NET} points={NET_DAYS} />
      </ChartGroup>
    ),
  },
]
