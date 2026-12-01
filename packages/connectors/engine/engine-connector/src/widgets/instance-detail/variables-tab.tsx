import { HandOffButton } from "@miragon/pulse-widget-shell/widgets"
import type { VariableValue } from "../../view-models.js"
import { VariablesTable } from "../instance-sections.js"
import { useActionAllowed } from "../lib/engine-action.js"
import { useHandOff, useHandOffsShown, type HandOff } from "../lib/hand-off.js"

/**
 * The model reads values through the tool (hosts treat its output as data); a fix is only
 * proposed, and only where a value can be set on the engine (`canSet`: not on a read-only engine
 * such as a Camunda 8 cluster).
 */
function checkVariablesHandOff(
  instanceId: string,
  definitionId: string,
  engineId: string | undefined,
  canSet: boolean,
): HandOff {
  return {
    intent: canSet ? "askAi.instance.checkVariables" : "askAi.instance.checkVariablesReadOnly",
    ids: { engine: engineId, processInstanceId: instanceId, processDefinitionId: definitionId },
  }
}

export function VariablesTab({
  variables,
  instanceId,
  definitionId,
  engineId,
  readOnly,
}: {
  variables: Record<string, VariableValue>
  instanceId: string
  definitionId: string
  engineId?: string
  readOnly: boolean
}) {
  const { ask } = useHandOff()
  const handOffs = useHandOffsShown()
  const canSet = useActionAllowed("engine_set_process_instance_variable", engineId)
  return (
    <>
      {handOffs && (
        <div className="mb-2">
          <HandOffButton
            action="checkVariables"
            prompt={ask(checkVariablesHandOff(instanceId, definitionId, engineId, canSet))}
          />
        </div>
      )}
      <VariablesTable
        variables={variables}
        instanceId={instanceId}
        engine={engineId}
        readOnly={readOnly}
      />
    </>
  )
}
