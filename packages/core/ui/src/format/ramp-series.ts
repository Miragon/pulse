import type { ChartSeries } from "./chart-types.js"

/**
 * How many series a chart draws on the blue ramp (`--chart-1`, `--chart-2`): the two it holds at
 * 3:1 on every surface, told apart by lightness (owner decision 2026-11-24). The charts refuse a
 * third in the words of {@link rampSeriesFindings}, which names it before a chart draws.
 */
const RAMP_SERIES_MAX = 2

/** The one kind a chart draws in red: open incidents. */
const INCIDENT = "incident"

/** A series a chart's colours do not allow, and why. */
export interface RampSeriesFinding {
  /** The series' key. */
  key: string
  /**
   * `ramp`: a series past the ramp's two, which a chart refuses; `kind`: a kind no chart knows,
   * since red is for open incidents only (`kind: "incident"`) and every other series takes the
   * ramp, where it counts.
   */
  rule: "ramp" | "kind"
  /** The finding in words, for a test's failure or a chart's error. */
  message: string
}

/** A kind as the words name it: a text in quotes, anything else by its type. */
const kindText = (kind: unknown): string => (typeof kind === "string" ? `"${kind}"` : typeof kind)

/**
 * The series a chart's colours do not allow, in the series' order: every series past the ramp's
 * {@link RAMP_SERIES_MAX} (series of `kind: "incident"` take the danger tone and do not count),
 * and every kind but `"incident"`, which a source's data can carry where the types do not hold
 * it. None: the chart draws each series in its colour. `chart` names the chart in the words.
 */
export function rampSeriesFindings(
  series: readonly ChartSeries[],
  chart = "A chart",
): RampSeriesFinding[] {
  const findings: RampSeriesFinding[] = []
  let ramp = 0
  for (const { key, kind: declared } of series) {
    // What a source's data holds, whatever the types say: `null` is no kind, as JSON writes none.
    const kind: unknown = declared
    if (kind === INCIDENT) continue
    if (kind !== undefined && kind !== null) {
      findings.push({
        key,
        rule: "kind",
        message: `${chart} draws "${key}" of kind ${kindText(kind)} on the blue ramp: red is for open incidents only (kind "${INCIDENT}"), and no other kind exists.`,
      })
    }
    ramp += 1
    if (ramp > RAMP_SERIES_MAX) {
      findings.push({
        key,
        rule: "ramp",
        message: `${chart} draws at most ${String(RAMP_SERIES_MAX)} series on the blue ramp, plus incidents in red, and "${key}" is past them. Split the chart into small multiples of a ChartGroup, or show the shares as MeterRows.`,
      })
    }
  }
  return findings
}
