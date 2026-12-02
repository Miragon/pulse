import {
  AlarmLabel,
  BarChart,
  CountBadge,
  CountFigure,
  HeatCalendar,
  HeatGrid,
  LineChart,
  MeterRows,
  type ChartPoint,
  type ChartSeries,
  type HeatCalendarDay,
  type HeatGridColumn,
} from "./index.js"
import type { RenderCase } from "./render-cases-primitives.js"

/**
 * SSR render cases of a page's own alarm (owner decision K3 of #768), aggregated by the
 * dashboard's (`render-cases-dashboard.tsx`): on a figure, a badge and a state label in the
 * page's words, as a chart's one red series beside the ramp's two, beside a stack, on a meter's
 * row, and on a grid's and a calendar's red bands. The kit adds no word of its own to any of
 * them, so the German scan finds the page's words and the kit's catalog alone.
 */

const LATE = { tone: "warning", label: "Past the delivery date" } as const
const BREACHED = { tone: "danger", label: "SLA breached" } as const

const SERIES: ChartSeries[] = [
  { key: "shipped", label: "Shipped" },
  { key: "returned", label: "Returned" },
  { key: "late", label: "Late shipments", kind: "alarm" },
]
const DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { shipped: 40, returned: 6, late: 3 } },
  { key: "d2", label: "Nov 23", values: { shipped: { atLeast: 50 }, returned: null, late: 0 } },
  { key: "d3", label: "Nov 24", values: { shipped: 47, returned: 9, late: 5 } },
]
const SHIFTS: HeatGridColumn[] = [
  { key: "early", label: "6:00", description: "6:00 to 14:00" },
  { key: "late", label: "14:00", description: "14:00 to 22:00" },
]
const DEPOTS: ChartPoint[] = [
  { key: "north", label: "North", values: { early: 0, late: 4 } },
  { key: "south", label: "South", values: { early: 7, late: null } },
]
const WEEK: HeatCalendarDay[] = [
  { date: "2026-03-09", value: 2 },
  { date: "2026-03-10", value: 0 },
  { date: "2026-03-11", value: { atLeast: 6 } },
  { date: "2026-03-12", value: null },
]

export const ALARM_RENDER_CASES: RenderCase[] = [
  {
    name: "CountFigure with an alarm",
    marker: "RC:CountFigureAlarm",
    render: () => (
      <CountFigure alarm={{ tone: "danger", label: "RC:CountFigureAlarm" }}>12</CountFigure>
    ),
  },
  {
    name: "CountBadge with an alarm",
    marker: "RC:CountBadgeAlarm",
    render: () => <CountBadge count={12} label="RC:CountBadgeAlarm" alarm={LATE} />,
  },
  {
    name: "AlarmLabel",
    marker: "RC:AlarmLabel",
    render: () => (
      <>
        <AlarmLabel alarm={BREACHED} />
        <AlarmLabel alarm={{ tone: "warning", label: "RC:AlarmLabel" }} iconOnlyBelow="sm" />
      </>
    ),
  },
  {
    name: "BarChart with an alarm",
    marker: "RC:BarChartAlarm",
    render: () => (
      <BarChart label="RC:BarChartAlarm" categoryLabel="Day" series={SERIES} points={DAYS} />
    ),
  },
  {
    name: "LineChart with an alarm",
    marker: "RC:LineChartAlarm",
    render: () => (
      <LineChart label="RC:LineChartAlarm" categoryLabel="Day" series={SERIES} points={DAYS} />
    ),
  },
  {
    name: "BarChart stacked with an alarm",
    marker: "RC:BarChartStackedAlarm",
    render: () => (
      <BarChart
        label="RC:BarChartStackedAlarm"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        stack={{ label: "Handled" }}
      />
    ),
  },
  {
    name: "MeterRows with an alarm",
    marker: "RC:MeterRowsAlarm",
    render: () => (
      <MeterRows
        label="Deliveries"
        rows={[
          { key: "on-time", label: "RC:MeterRowsAlarm", value: 312 },
          { key: "late", label: "Late", value: 28, kind: "alarm" },
        ]}
      />
    ),
  },
  {
    name: "HeatGrid of an alarm",
    marker: "RC:HeatGridAlarm",
    render: () => (
      <HeatGrid
        label="RC:HeatGridAlarm"
        categoryLabel="Depot"
        kind="alarm"
        columns={SHIFTS}
        rows={DEPOTS}
      />
    ),
  },
  {
    name: "HeatCalendar of an alarm",
    marker: "RC:HeatCalendarAlarm",
    render: () => <HeatCalendar label="RC:HeatCalendarAlarm" kind="alarm" days={WEEK} />,
  },
]
