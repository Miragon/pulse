import { keptValue } from "./kept.js"
import { EMPTY, localeTag, NBSP, unitLanguage } from "./locale.js"

// Never `toFixed`/argument-less `toLocaleString()` (ESLint-gated): both ignore the view's locale.

function isNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

const formats = new Map<string, Intl.NumberFormat>()

/**
 * The `Intl.NumberFormat` of the locale `tag` (`undefined` is the runtime's own, a key of its own,
 * never "en") with `options`, built once and kept (`keptValue`): building one takes ten times as
 * long as writing a number with it, and a year's calendar or a chart's table writes hundreds a
 * render. Its key is the tag each call reads and the options, as JSON, never the view's current
 * locale, so a locale set later writes in its own from the next call. Arguments with no key
 * (`keyed`) are built anew on each call.
 */
function numberFormat(
  tag: string | undefined,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const make = () => new Intl.NumberFormat(tag, options)
  return keyed(tag, options)
    ? keptValue(formats, JSON.stringify([tag, options], nonFinite), make)
    : make()
}

/**
 * A number JSON writes as `null` (`NaN`, `Infinity`) keeps a key of its own, an array of its text
 * that no keyed option holds, so `Intl` reads it, never a `null` or a text kept before.
 */
const nonFinite = (_: string, v: unknown) =>
  typeof v === "number" && !Number.isFinite(v) ? [String(v)] : v

const OPTION_TYPES = ["string", "number", "boolean", "undefined"]

/**
 * Whether JSON writes the arguments as `Intl` reads them: a string tag or `undefined`, no options
 * or a plain object of plain values, each of them its own and enumerable. A page without a build
 * passes what no type stops: a `null` (JSON writes it as it writes `undefined`), an `Intl.Locale`
 * (`{}`), an option an object inherits, holds without enumerating it or writes through its
 * `toString`. Those have no key, so `Intl` reads them anew on each call and refuses what it
 * refuses. Exotic inputs still part from `Intl`'s own reads: a `Proxy` whose `get` answers a key
 * its `ownKeys` does not list, a getter whose answer changes from one read to the next (no check
 * short of `Intl`'s reads sees either) and an option set on `Object.prototype` itself take another
 * call's format, and a getter that throws on a key `Intl` never reads throws here.
 */
function keyed(tag: unknown, options: unknown): boolean {
  return (
    (tag === undefined || typeof tag === "string") &&
    (options === undefined ||
      (options !== null &&
        Object.getPrototypeOf(options) === Object.prototype &&
        Object.getOwnPropertyNames(options).length === Object.keys(options).length &&
        Object.values(options).every((v) => v === null || OPTION_TYPES.includes(typeof v))))
  )
}

export function formatNumber(
  value: number | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  if (!isNumber(value)) return EMPTY
  return numberFormat(localeTag(), options).format(value)
}

/**
 * The most fraction digits {@link formatNumber} writes a number in with `options`: their own,
 * else their style's (2 for euros, 0 for yen, 3 for a decimal).
 */
export function fractionDigitsOf(options: Intl.NumberFormatOptions): number {
  return resolvedNumberOptions(options).maximumFractionDigits ?? 0
}

/**
 * What {@link formatNumber} writes with `options`, as `Intl` resolves them in the view's locale:
 * its style, currency, unit, unit display and digits, each default filled in.
 */
export function resolvedNumberOptions(
  options: Intl.NumberFormatOptions,
): Intl.ResolvedNumberFormatOptions {
  return numberFormat(localeTag(), options).resolvedOptions()
}

/**
 * A count: exact, a lower bound that a capped read vouches for (`{ atLeast }`), or unknown
 * (`null`), which renders "—", never a `0` that reads as fact.
 */
export type Count = number | { atLeast: number } | null | undefined

/** "At least": `≥ 2,000` for an exact count, `10k+` for a compact one. */
const AT_LEAST_PREFIX = `≥${NBSP}`
const AT_LEAST_SUFFIX = "+"

function boundOf(count: Count): { value: number | null | undefined; atLeast: boolean } {
  return typeof count === "object" && count !== null
    ? { value: count.atLeast, atLeast: true }
    : { value: count, atLeast: false }
}

/** `1,234`; a lower bound `≥ 2,000`; unknown `—`. */
export function formatCount(count: Count): string {
  return countIn(count, localeTag())
}

/**
 * {@link formatCount} in the `Intl` locale `tag` (`undefined` is the runtime's own): the kit's own
 * text writes its counts in the locale of its words, the format locale's formatters in theirs.
 */
export function countIn(count: Count, tag: string | undefined): string {
  const { value, atLeast } = boundOf(count)
  if (!isNumber(value)) return EMPTY
  const text = numberFormat(tag).format(value)
  return atLeast ? `${AT_LEAST_PREFIX}${text}` : text
}

/** Where a language starts to shorten: English from a thousand, German from a million. */
const COMPACT_FROM = { en: 1000, de: 1_000_000 } as const
/** A compact count's notation: `1.2k`, `1,5 Mio.`. */
const COMPACT: Intl.NumberFormatOptions = { notation: "compact", maximumFractionDigits: 1 }

/**
 * Below the language's threshold exact and grouped (`999`, German `12.345`), above it compact in
 * the view's locale (`1.2k`, `1.5M`, German `1,5 Mio.`), a lower bound with a `+` (`10k+`);
 * unknown `—`. English writes the thousands with a small `k` and keeps `M` and `B`, so a million
 * never reads as the minutes of a duration (`3m 7s`). For a narrow place with the exact count
 * beside it (a tooltip, a title).
 */
export function formatCompactCount(count: Count): string {
  return compactCountIn(count, localeTag(), unitLanguage())
}

/** {@link formatCompactCount} in the `Intl` locale `tag`, shortened from `language`'s threshold. */
export function compactCountIn(
  count: Count,
  tag: string | undefined,
  language: "de" | "en",
): string {
  const { value, atLeast } = boundOf(count)
  if (!isNumber(value)) return EMPTY
  const text =
    Math.abs(value) < COMPACT_FROM[language]
      ? numberFormat(tag).format(value)
      : numberFormat(tag, COMPACT).format(value).replace(/K$/, "k")
  return atLeast ? `${text}${AT_LEAST_SUFFIX}` : text
}

export interface PercentFormatOptions {
  /** Default 1, raised to `minimumFractionDigits` when that is larger. */
  maximumFractionDigits?: number
  /** Default 0; set it equal to the maximum for aligned table columns. */
  minimumFractionDigits?: number
  signed?: boolean
}

function percentOptions(
  options: PercentFormatOptions | undefined,
  signedDefault: boolean,
): Intl.NumberFormatOptions {
  const minimumFractionDigits = options?.minimumFractionDigits ?? 0
  return {
    // Intl throws for a maximum below the minimum, and this runs during render.
    maximumFractionDigits: Math.max(options?.maximumFractionDigits ?? 1, minimumFractionDigits),
    minimumFractionDigits,
    signDisplay: (options?.signed ?? signedDefault) ? "exceptZero" : "auto",
  }
}

/** Takes PERCENT units: 3.7 means 3.7 %. */
export function formatPercent(
  percent: number | null | undefined,
  options?: PercentFormatOptions,
): string {
  if (!isNumber(percent)) return EMPTY
  return numberFormat(localeTag(), {
    style: "percent",
    ...percentOptions(options, false),
  }).format(percent / 100)
}

export function formatPercentPoints(
  points: number | null | undefined,
  options?: PercentFormatOptions,
): string {
  if (!isNumber(points)) return EMPTY
  const n = numberFormat(localeTag(), percentOptions(options, true)).format(points)
  return `${n}${NBSP}${unitLanguage() === "de" ? "Pp." : "pp"}`
}

const PERIOD_UNITS: Record<"de" | "en", Record<string, [one: string, other: string]>> = {
  en: { m: ["minute", "minutes"], h: ["hour", "hours"], d: ["day", "days"], w: ["week", "weeks"] },
  de: {
    m: ["Minute", "Minuten"],
    h: ["Stunde", "Stunden"],
    d: ["Tag", "Tage"],
    w: ["Woche", "Wochen"],
  },
}

/** "7d" → "7 days"; anything that is not such a token comes back unchanged. */
export function formatPeriod(period: string | null | undefined): string {
  if (!period) return EMPTY
  const match = /^(\d+)\s*([mhdw])$/i.exec(period.trim())
  if (!match) return period
  const count = Number(match[1])
  const [one, other] = PERIOD_UNITS[unitLanguage()][match[2].toLowerCase()]
  return `${formatNumber(count)}${NBSP}${count === 1 ? one : other}`
}
