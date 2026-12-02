import { formatNumber } from "../../format/index.js"
import type { ChartNumberFormat } from "../../format/chart-types.js"
import { fractionDigitsOf, resolvedNumberOptions } from "../../format/numbers.js"

/**
 * A number of the page's own unit (`{ number: { style: "currency", currency: "EUR" } }`) as a
 * chart writes it, through the kit's `formatNumber` in the view's locale: in the table, the
 * tooltip and the spoken words alike, and on the axis in the digits its steps need. Pure, so the
 * words are tested without a render.
 */

/**
 * The styles a chart's own number takes, none the default (`"decimal"`): never Intl's
 * `percent`, which reads 0.037 as 3.7 %.
 */
const STYLES: readonly unknown[] = [undefined, "decimal", "currency", "unit"]

/**
 * The format of a unit that is a number of the page's own in a style a chart takes. Any other
 * unit throws (`"euro"`, which a page without types can pass, or Intl's `percent` style): a
 * figure written in the wrong unit would read as fact, and a percentage is the unit `"percent"`.
 */
export function numberFormatOf(unit: unknown): ChartNumberFormat {
  const format: unknown =
    typeof unit === "object" && unit !== null && "number" in unit ? unit.number : undefined
  const takes = typeof format === "object" && format !== null
  if (takes && STYLES.includes("style" in format ? format.style : undefined)) return format
  throw new RangeError(
    `A chart's unit is "count", "duration", "percent" or { number } in the style "decimal", "currency" or "unit", never ${JSON.stringify(unit)}.`,
  )
}

/** The `Intl.NumberFormat` options of a page's number, only those a chart takes. */
const numberOptions = (format: ChartNumberFormat): Intl.NumberFormatOptions => {
  const { style, currency, unit, unitDisplay, maximumFractionDigits } = format
  return { style, currency, unit, unitDisplay, maximumFractionDigits }
}

/** The fraction digits a page's number is written in: its own, else its style's (2 for euros). */
export function numberDigits(format: ChartNumberFormat): number {
  return fractionDigitsOf(numberOptions(format))
}

/**
 * What a page's number writes its axis in, its defaults resolved as `Intl` resolves them: its
 * style, currency, unit and unit display, and its digits. Two formats that write alike share it
 * (`"eur"` and `"EUR"`, euros with their own 2 digits named or not, a unit's `"short"` display
 * named or not), so a `ChartGroup` gives them one value axis; euros apart from dollars, and from
 * euros in whole digits, whose axis steps no finer than a euro.
 */
export function numberAxisKey(format: ChartNumberFormat): string {
  const resolved = resolvedNumberOptions(numberOptions(format))
  const { style, currency, unit, unitDisplay, maximumFractionDigits } = resolved
  return JSON.stringify([style, currency, unit, unitDisplay, maximumFractionDigits])
}

/**
 * A value in the page's number (`€1,250.50`, `-€320.00`, `12.5 kB`): one that rounds to none in
 * its digits reads as none, never `-€0.00`, as a duration's difference does.
 */
export function numberText(n: number, format: ChartNumberFormat): string {
  const none = Math.abs(n) < 0.5 * 10 ** -numberDigits(format)
  return formatNumber(none ? 0 : n, numberOptions(format))
}

/** An axis that steps in whole numbers writes no fraction: `€2,000`, never `€2,000.00`. */
const WHOLE: Intl.NumberFormatOptions = { minimumFractionDigits: 0, maximumFractionDigits: 0 }
/**
 * An axis that reaches ten thousand either way, compact as one of counts (`€12k`, `€1.5M`, German
 * in full below a million, `15.000 €`, and `1,5 Mio. €` from it), its thousands grouped as the
 * table groups them: Intl's compact form writes four digits it keeps in full without their
 * separator (German `5000 €` beside `10.000 €`) unless grouping is `true`, its `"always"`.
 */
const COMPACT: Intl.NumberFormatOptions = {
  ...WHOLE,
  notation: "compact",
  maximumFractionDigits: 1,
  useGrouping: true,
}

/**
 * A tick of the page's number on an axis whose step needs `digits` fraction digits: whole where
 * it needs none (`€2,000`), else in the number's own (`€0.10`, which its step never needs more
 * than), and compact where the axis reaches ten thousand either way (`digits` `null`), as an
 * axis of counts is (`€12k`, German `5.000 €` and `1,5 Mio. €`).
 */
export function numberTickText(
  n: number,
  format: ChartNumberFormat,
  digits: number | null,
): string {
  const axis = digits === null ? COMPACT : digits === 0 ? WHOLE : {}
  return formatNumber(n, { ...numberOptions(format), ...axis }).replace(/(\d)K/, "$1k")
}
