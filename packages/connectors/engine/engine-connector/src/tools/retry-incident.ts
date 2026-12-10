/**
 * `engine_retry_incident` (S5 of #842, owner decisions W2, W4 and W9): the contract tool of
 * engine-core's `IncidentRetries` on either dialect, a write of the `operations` toolset, never
 * admin only: it is not destructive. What it does on each dialect is `retryIncidentOn`'s.
 */

import { retryIncidentOn } from "../lib/core-adapter/incident-retry.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { retryIncidentInput } from "../schemas/index.js"
import { ENGINE_RETRY_INCIDENT } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

export function registerRetryIncidentTool(register: EngineToolRegistrar): void {
  register({
    name: ENGINE_RETRY_INCIDENT,
    category: "incidents",
    description:
      "Retry an open incident: its failed job runs again and the incident closes. Camunda 7 sets " +
      "the retries of its job or external task to 1 (a copy in a calling instance retries its " +
      "root cause) and refuses a custom incident. A Camunda 8 cluster sets its job's retries to " +
      "1, then resolves it, and takes only an incident of a job without retries (*_NO_RETRIES).",
    annotations: { destructiveHint: false, openWorldHint: true },
    dialects: EVERY_DIALECT,
    audit: { targets: ["incidentId"] },
    inputSchema: { ...retryIncidentInput.shape, ...engineParamShape },
    handler: (registry: EngineRegistry, args, call?: EngineCallContext) =>
      retryIncidentOn(resolveRuntimeEngine(args.engine, registry, call), args.incidentId),
  })
}
