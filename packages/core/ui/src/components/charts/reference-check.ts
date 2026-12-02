import type { ChartReference } from "../../format/chart-types.js"

/**
 * The references a chart draws, and the refusal of what it cannot draw: a page without types can
 * pass anything, and each such value throws a RangeError that names it and what a chart takes,
 * which fails the page's section alone. Pure, so the refusal is tested without a render.
 */

/** No references: the default of every chart, one array. */
const NONE: readonly ChartReference[] = []

/** Marks a value JSON has no text for, so its text stands bare, never quoted as a string. */
const BARE = "\u0000"

/**
 * A value as a refusal names it: as JSON, a number that is not finite (`NaN`) and a BigInt
 * (`500n`) as their text, unquoted, so neither reads as a string a page passed; a value JSON has
 * no text for by its type, one that holds itself so. A stack's refusals name theirs so too.
 */
export function describeValue(value: unknown): string {
  try {
    const text = JSON.stringify(value, (_, v: unknown) => {
      if (typeof v === "bigint") return `${BARE}${String(v)}n${BARE}`
      return typeof v === "number" && !Number.isFinite(v) ? `${BARE}${String(v)}${BARE}` : v
    }) as string | undefined
    return text?.replace(/"\\u0000(.*?)\\u0000"/g, "$1") ?? typeof value
  } catch {
    return "a value that holds itself"
  }
}

/** Whether a chart draws a reference: a finite number and words. */
function drawable(reference: unknown): boolean {
  const { value, label } = (reference ?? {}) as Partial<Record<keyof ChartReference, unknown>>
  const finite = typeof value === "number" && Number.isFinite(value)
  return finite && typeof label === "string" && label.trim() !== ""
}

/**
 * The references a chart draws, none by default (`undefined`, or a page's `null`). It throws a
 * RangeError for references that are not a list (one reference alone, say) and for a reference
 * that is not a finite number with its words (a lower bound `{ atLeast }`, an unknown `null`, the
 * text `"500"`, `NaN`, no label): a line where nobody knows the value, or one without its words,
 * would read as fact.
 */
export function referencesOf(chart: string, references: unknown): readonly ChartReference[] {
  if (references === undefined || references === null) return NONE
  if (!Array.isArray(references)) {
    throw new RangeError(
      `${chart} takes its references as a list, [{ value, label }, …], never ${describeValue(references)}.`,
    )
  }
  const refused = references.findIndex((reference) => !drawable(reference))
  if (refused >= 0) {
    throw new RangeError(
      `${chart}'s reference is { value, label }, a finite number in the chart's unit and its words, never ${describeValue(references[refused])}: a lower bound or an unknown value has no line to draw, and a line without words says nothing.`,
    )
  }
  return references as readonly ChartReference[]
}
