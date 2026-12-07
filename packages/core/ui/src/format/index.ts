// `@miragon/pulse-ui/format`: the one set of formatters every Pulse UI renders dates, times,
// durations, numbers, counts and ids with, framework-free (no React, no DOM, no import outside
// this folder: `ui-foundation-entries-import-nothing` in .dependency-cruiser.cjs), so a UI on
// another framework (the VS Code webview on Preact, the extension's core) shows them as the MCP
// views do. They render in the locale set once with `setFormatLocale` (the runtime's own until
// then; a test resets it with `setFormatLocale(undefined)`). The root entry exports the same names.
// Beside them a chart's data: its types, its values and points from rows the kit did not shape
// (unknown stays unknown, never a 0), and the ramp check a page runs on its series.
export {
  setFormatLocale,
  getFormatLocale,
  getFormatTimeZone,
  subscribeFormatLocale,
  type FormatLocale,
} from "./locale.js"
export {
  formatTimestamp,
  formatDate,
  formatTime,
  formatClock,
  formatInstant,
  formatRelativeTime,
  type TimeOptions,
  type ClockOptions,
} from "./dates.js"
export {
  formatNumber,
  formatCount,
  formatCompactCount,
  formatPercent,
  formatPercentPoints,
  formatPeriod,
  type Count,
  type PercentFormatOptions,
} from "./numbers.js"
export { formatDuration } from "./duration.js"
export { truncate, shortId, namesApart } from "./text.js"
export type {
  ChartDomain,
  ChartNumberFormat,
  ChartPoint,
  ChartReference,
  ChartSeries,
  ChartStack,
  ChartUnit,
  HeatCalendarDay,
  HeatGridColumn,
} from "./chart-types.js"
export { chartValueOf, chartPointsOf, type ChartPointsOptions } from "./chart-data.js"
export { rampSeriesFindings, type RampSeriesFinding } from "./ramp-series.js"
