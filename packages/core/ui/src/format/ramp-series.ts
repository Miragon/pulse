import type { ChartSeries } from "./chart-types.js"

/**
 * How many series a chart draws on the blue ramp (`--chart-1`, `--chart-2`): the two it holds at
 * 3:1 on every surface, told apart by lightness (owner decision 2026-11-24). The charts refuse a
 * third in the words of {@link rampSeriesFindings}, which names it before a chart draws.
 */
const RAMP_SERIES_MAX = 2

/** The kind of open incidents, which a chart draws in red. */
const INCIDENT = "incident"
/** The kind of the page's own alarm (owner decision K3 of #768), the other red a chart draws. */
const ALARM = "alarm"

/** A series a chart's colours do not allow, and why. */
export interface RampSeriesFinding {
  /** The series' key. */
  key: string
  /**
   * `ramp`: a series past the ramp's two, which a chart refuses; `kind`: a kind no chart knows,
   * since red is for open incidents (`kind: "incident"`) and the page's alarm (`kind: "alarm"`)
   * only and every other series takes the ramp, where it counts; `red`: a red series beside the
   * page's alarm (open incidents or a second alarm), which a chart refuses: both take the one red,
   * so they would read as one.
   */
  rule: "ramp" | "kind" | "red"
  /** The finding in words, for a test's failure or a chart's error. */
  message: string
}

/** A kind as the words name it: a text in quotes, anything else by its type. */
const kindText = (kind: unknown): string => (typeof kind === "string" ? `"${kind}"` : typeof kind)

/** A red kind, drawn in the danger tone: open incidents, or the page's alarm. */
type RedKind = typeof INCIDENT | typeof ALARM

/** A kind a chart draws in red, the danger tone, never on the ramp: `incident` or `alarm`. */
export const isRedKind = (kind: unknown): kind is RedKind => kind === INCIDENT || kind === ALARM

/** A red series: open incidents or the page's alarm. */
interface Red {
  key: string
  kind: RedKind
}

/**
 * A red series after the chart's `first`, refused where either is the page's alarm: both take the
 * one red, so the alarm would read as the incidents, or two alarms as one. Incident series beside
 * each other share the red, as charts drew them before the alarm came.
 */
function redFindings(chart: string, series: Red, first: Red | undefined): RampSeriesFinding[] {
  if (first === undefined || (series.kind !== ALARM && first.kind !== ALARM)) return []
  return [
    {
      key: series.key,
      rule: "red",
      message: `${chart} draws "${series.key}" of kind "${series.kind}" beside "${first.key}" of kind "${first.kind}": a chart draws the page's alarm alone in red, never beside open incidents or a second alarm, which would read as one. Draw the alarm in a chart of its own.`,
    },
  ]
}

/**
 * A series on the ramp at its `place` there (1 for the first): a finding for a kind no chart
 * knows, which it still draws on the ramp, and for a place past the ramp's two.
 */
function rampFindings(
  chart: string,
  key: string,
  kind: unknown,
  place: number,
): RampSeriesFinding[] {
  const findings: RampSeriesFinding[] = []
  if (kind !== undefined && kind !== null) {
    findings.push({
      key,
      rule: "kind",
      message: `${chart} draws "${key}" of kind ${kindText(kind)} on the blue ramp: red is for open incidents (kind "${INCIDENT}") and the page's alarm (kind "${ALARM}") only, and no other kind exists.`,
    })
  }
  if (place > RAMP_SERIES_MAX) {
    findings.push({
      key,
      rule: "ramp",
      message: `${chart} draws at most ${String(RAMP_SERIES_MAX)} series on the blue ramp, plus incidents or the page's alarm in red, and "${key}" is past them. Split the chart into small multiples of a ChartGroup, or show the shares as MeterRows.`,
    })
  }
  return findings
}

/**
 * The series a chart's colours do not allow, in the series' order: every series past the ramp's
 * {@link RAMP_SERIES_MAX} (red series, `kind: "incident"` or `"alarm"`, take the danger tone and
 * do not count), every red series after the first where one of them is the page's alarm (a chart
 * draws one alarm and never beside open incidents, while any number of incident series share the
 * red), and every other kind, which a source's data can carry where the types do not hold it.
 * None: the chart draws each series in its colour. `chart` names the chart in the words.
 */
export function rampSeriesFindings(
  series: readonly ChartSeries[],
  chart = "A chart",
): RampSeriesFinding[] {
  const findings: RampSeriesFinding[] = []
  let ramp = 0
  let first: Red | undefined
  for (const { key, kind: declared } of series) {
    // What a source's data holds, whatever the types say: `null` is no kind, as JSON writes none.
    const kind: unknown = declared
    if (isRedKind(kind)) {
      findings.push(...redFindings(chart, { key, kind }, first))
      first ??= { key, kind }
    } else {
      ramp += 1
      findings.push(...rampFindings(chart, key, kind, ramp))
    }
  }
  return findings
}
