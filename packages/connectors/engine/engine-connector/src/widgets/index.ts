import type { ReadFailure } from "@miragon/pulse-ui"
import { readFailureOf } from "./lib/health-verdict.js"

export { engineViews } from "./views.js"
export { cockpitAfterFailedStart } from "./cockpit-app/failed-start.js"
export { cockpitNamesEngine } from "./cockpit-app/page-start.js"
export { readFailureOf }
export { isRefusedCondition } from "../lib/shared/refused-condition.js"
export { variableConditionsMostOf } from "../lib/shared/variable-conditions-most.js"

/**
 * @deprecated Use `readFailureOf`, the same function under the one name of a failed read (owner
 * decision 2026-12-12). Leaves `./widgets` in 0.45.0.
 */
export const healthFailureOf: typeof readFailureOf = readFailureOf

/**
 * @deprecated Use `ReadFailure` of `@miragon/pulse-ui`, the same four cases, toned by its
 * `READ_FAILURE_TONES` (owner decision 2026-12-12). Leaves `./widgets` in 0.45.0.
 */
export type HealthFailure = ReadFailure
