/**
 * How many variable conditions an instance list takes (#980), browser code, so the server's schema
 * and guard and the web app's condition dialog read one number each: a list takes
 * `VARIABLE_CONDITIONS_MOST`, a Camunda 7 engine's `C7_VARIABLE_CONDITIONS_MOST`, since each
 * condition reads the history's variables of every instance the list's version or process holds
 * (`data/screens/instance-list-data.ts` refuses more before anything is read).
 */

/** The most conditions a list takes; an engine may take fewer. */
export const VARIABLE_CONDITIONS_MOST = 5

/** The most conditions a list takes on a Camunda 7 engine. */
export const C7_VARIABLE_CONDITIONS_MOST = 3

/**
 * The most conditions a list of an engine of `dialect` (an `EngineDialect`, as a page reads it from
 * the engine list) takes; unknown, the most any list takes.
 */
export function variableConditionsMostOf(dialect: string | undefined): number {
  return dialect === "c7" ? C7_VARIABLE_CONDITIONS_MOST : VARIABLE_CONDITIONS_MOST
}
