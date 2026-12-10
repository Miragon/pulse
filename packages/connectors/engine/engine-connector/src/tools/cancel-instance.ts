/**
 * `engine_cancel_process_instance` (S8 of #842, owner decisions W4, W9, W10 (a) and W11 (a)): the
 * contract tool of engine-core's `InstanceCancellations` on either dialect, admin only
 * (`ADMIN_ONLY_TOOLS`) as every cancel is, and destructive, so it answers its plan first and
 * cancels on the call that carries its token (S7). `engine_delete_process_instance` keeps Camunda
 * 7's cascade and flags. What it does on each dialect is `cancelInstanceOn`'s.
 */

import { cancelInstanceOn, cancelPlanOf } from "../lib/core-adapter/instance-cancel.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { cancelProcessInstanceInput } from "../schemas/index.js"
import { ENGINE_CANCEL_PROCESS_INSTANCE } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

export function registerCancelInstanceTool(register: EngineToolRegistrar): void {
  register({
    name: ENGINE_CANCEL_PROCESS_INSTANCE,
    category: "process-instances",
    description:
      "Cancel a running root process instance: it ends with the instances it called, and its " +
      "open incidents close. Irreversible. A called instance is refused, naming its root. The " +
      "reason goes into Pulse's audit line; the engine keeps none.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: EVERY_DIALECT,
    audit: { targets: ["processInstanceId"], reason: "reason" },
    plan: { requests: (args, registry) => cancelPlanOf(args, registry) },
    inputSchema: { ...cancelProcessInstanceInput.shape, ...engineParamShape },
    handler: (registry: EngineRegistry, args, call?: EngineCallContext) =>
      cancelInstanceOn(resolveRuntimeEngine(args.engine, registry, call), args),
  })
}
