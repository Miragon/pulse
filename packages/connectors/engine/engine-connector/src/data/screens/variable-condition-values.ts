/**
 * Whether a variable condition's value reads as the type it compares as (the screens'
 * `VariableConditionTypes`: the type `as` names, the one its operator implies, else the one its
 * value reads as), the rule the instance list's schema refuses a condition by
 * (schemas/variable-conditions.ts), here beside the screens' format, which only the data builders
 * import: a number an engine compares, a boolean, a date as an instant with its offset (no zone of
 * the server's); a text and null take any value, and a pattern any text.
 */

import { type VariableConditionData, VariableConditionTypes } from "@miragon/pulse-screens"

/** A date as an instant: its wall clock and its offset, which the builder needs (no zone of the server's). */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/

/** A number as an engine compares one: an optional minus, digits, an optional fraction. */
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/

/** What a value of each type a condition compares as must look like; text and null take any. */
const VALUE_RULES: Readonly<Record<string, RegExp>> = {
  number: NUMBER,
  boolean: /^(?:true|false)$/,
  date: INSTANT,
}

/** True where `condition`'s value reads as the type it compares as, and for every pattern. */
export function readsAsItsType(condition: VariableConditionData): boolean {
  return (
    condition.operator === "like" ||
    (VALUE_RULES[VariableConditionTypes.of(condition)]?.test(condition.value) ?? true)
  )
}
