import { z } from "zod"
import { readsAsItsType } from "../data/screens/variable-condition-values.js"
import { VARIABLE_CONDITIONS_MOST } from "../lib/shared/variable-conditions-most.js"

/**
 * The variable conditions of an instance list, as the instance list feed and `engine_get_screen`
 * take them (#980): each a variable's name, how it compares, the value as text and, optionally, the
 * type the value compares as, refused where the value does not read as that type (`readsAsItsType`,
 * beside the screens' format in src/data, which alone imports it, as the process numbers' schema
 * takes its time zone rule from there). An engine may refuse a kind of condition or a number of them
 * before it reads (data/screens/instance-list-data.ts).
 */

/**
 * One condition: a variable's name (case sensitive), how it compares (like takes `*` as a
 * wildcard), the value as text (a date an instant with its offset) and the type it compares as,
 * by the value and the operator without `as`. Its fields carry no description of their own: the
 * model reads what it needs in the one of the parameter that takes them (`getScreenInput`), within
 * the shrink-only budget of what it reads.
 */
const variableCondition = z
  .strictObject({
    name: z.string().min(1),
    operator: z.enum(["equals", "notEquals", "like", "greaterThan", "lessThan"]),
    value: z.string(),
    as: z.enum(["text", "number", "boolean", "date", "null"]).optional(),
  })
  .refine(readsAsItsType, {
    message: "The value does not read as the type it compares as (a date needs its offset).",
  })

/** A variable condition as a call gives it. */
export type VariableConditionInput = z.output<typeof variableCondition>

/** Variable conditions, all of which hold, at most `VARIABLE_CONDITIONS_MOST`. */
export const variableConditions = z.array(variableCondition).max(VARIABLE_CONDITIONS_MOST)
