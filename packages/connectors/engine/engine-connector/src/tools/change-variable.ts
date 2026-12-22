/**
 * `engine_change_variable` (S9 of #842, owner decisions W1, W4 and W9): the contract tool of
 * engine-core's `VariableChanges` on either dialect, a write of the `operations` toolset, never
 * admin only: it is not destructive, as Camunda 7's own variable write is not. Its value is JSON
 * text, so every digit reaches the engine. What it does on each dialect is `changeVariableOn`'s.
 */

import { changeVariableOn } from "../lib/core-adapter/variable-change.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { CUT_VALUE_WRITE_RULE } from "../lib/mcp/variable-truncation.js"
import { changeVariableInput } from "../schemas/index.js"
import { ENGINE_CHANGE_VARIABLE } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

export function registerChangeVariableTool(register: EngineToolRegistrar): void {
  register({
    name: ENGINE_CHANGE_VARIABLE,
    category: "process-instances",
    description:
      "Set one variable in a running process instance's own scope to a JSON value. Camunda 7 " +
      "keeps the variable's type and refuses a value it cannot hold; a Camunda 8 cluster keeps " +
      "no type. Write a value back in the form it was read: a read's valueJson unchanged, a " +
      `Long's digit string unquoted. ${CUT_VALUE_WRITE_RULE}`,
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    dialects: EVERY_DIALECT,
    audit: { targets: ["processInstanceId", "variableName"] },
    inputSchema: { ...changeVariableInput.shape, ...engineParamShape },
    handler: (registry: EngineRegistry, args, call?: EngineCallContext) =>
      changeVariableOn(resolveRuntimeEngine(args.engine, registry, call), args),
  })
}
