import { TableEmptyState } from "@miragon/pulse-ui"
import { HandOffButton } from "@miragon/pulse-widget-shell/widgets"
import { useT } from "../../messages/use-t.js"
import { ENGINE_CHANGE_VARIABLE } from "../../tool-names.js"
import type { EngineDialect, VariableValue } from "../../view-models.js"
import { VariablesTable } from "../instance-sections.js"
import { useActionAllowed } from "../lib/engine-action.js"
import { useHandOff, useHandOffsShown, type HandOff } from "../lib/hand-off.js"

/**
 * The model reads values through the tool (hosts treat its output as data); a fix is only
 * proposed, and only where a value can be set on the engine (`canSet`: not on a read-only engine,
 * a Camunda 8 cluster's by the contract's variable change, #842 S9).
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

/**
 * The instance's variables. An ended instance's offer no check: its hand-off asks what could
 * explain open incidents and proposes corrections, and an ended instance has neither. Where its
 * Camunda 7 history holds none (`fromHistory`, below history level audit), the tab says so instead
 * of "No variables".
 */
export function VariablesTab({
  variables,
  instanceId,
  definitionId,
  engineId,
  readOnly,
  ended = false,
  fromHistory = false,
  dialect,
  businessKey,
}: {
  variables: Record<string, VariableValue>
  instanceId: string
  definitionId: string
  engineId?: string
  readOnly: boolean
  ended?: boolean
  fromHistory?: boolean
  dialect?: EngineDialect | undefined
  businessKey?: string | null
}) {
  const t = useT()
  const { ask } = useHandOff()
  const handOffs = useHandOffsShown()
  const write = dialect === "c8" ? ENGINE_CHANGE_VARIABLE : "engine_set_process_instance_variable"
  const canSet = useActionAllowed(write, engineId)
  return (
    <>
      {handOffs && !ended && (
        <div className="mb-2">
          <HandOffButton
            action="checkVariables"
            prompt={ask(checkVariablesHandOff(instanceId, definitionId, engineId, canSet))}
          />
        </div>
      )}
      {fromHistory && Object.keys(variables).length === 0 ? (
        <TableEmptyState>{t("instanceDetail.noHistoricVariables")}</TableEmptyState>
      ) : (
        <VariablesTable
          variables={variables}
          instanceId={instanceId}
          engine={engineId}
          readOnly={readOnly}
          dialect={dialect}
          businessKey={businessKey}
        />
      )}
    </>
  )
}
