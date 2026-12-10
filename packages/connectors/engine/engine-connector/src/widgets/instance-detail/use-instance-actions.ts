import type { EngineDialect, InstanceDetailData } from "../../view-models.js"
import { useT, type T } from "../../messages/use-t.js"
import { useEngineAction, type ActionConfirmation } from "../lib/engine-action.js"
import { useEngineEnvironment } from "../lib/engine-context.js"
import { useIncidentRecovery } from "../process-incidents/use-incident-recovery.js"
import { instanceName, writeFeedback } from "../lib/write-feedback.js"
import { instanceLines, useInstanceCancel, type WriteTarget } from "./use-instance-cancel.js"

interface SuspensionArgs extends Record<string, unknown> {
  processInstanceId: string
  suspended: boolean
  engine?: string
}

function suspensionConfirmation(
  t: T,
  suspend: boolean,
  instance: InstanceDetailData["instance"],
  where: WriteTarget,
): ActionConfirmation {
  const target = instanceLines(t, instance, where)
  return suspend
    ? {
        title: t("instanceDetail.confirmSuspendTitle"),
        description: t("instanceDetail.confirmSuspendDescription"),
        target,
        confirmLabel: t("instanceDetail.confirmSuspend"),
        keepLabel: t("instanceDetail.keepRunning"),
      }
    : {
        title: t("instanceDetail.confirmActivateTitle"),
        description: t("instanceDetail.confirmActivateDescription"),
        target,
        confirmLabel: t("instanceDetail.confirmActivate"),
        keepLabel: t("instanceDetail.keepSuspended"),
      }
}

/**
 * Writes are offered for the current state only: never on an ended or cancelled instance, nor
 * while a failed refetch leaves it `unconfirmed` (completing the last task makes the runtime read 404).
 * On a cluster (`dialect` c8) the cancel is the contract's (#842 S8), offered on a root instance
 * alone, since a cluster refuses to cancel a called one.
 */
export function useInstanceActions({
  engine: engineId,
  data,
  unconfirmed,
  dialect,
}: {
  engine: string
  data: InstanceDetailData | null
  unconfirmed: boolean
  dialect?: EngineDialect | undefined
}) {
  const t = useT()
  const instanceId = data?.instance.id ?? ""
  const current = !!data && !data.instance.ended && !unconfirmed
  const { cancel, cancelled, request } = useInstanceCancel({
    engineId,
    data,
    current,
    onCluster: dialect === "c8",
  })
  const isActionable = current && !cancelled
  const suspension = useEngineAction<SuspensionArgs>({
    tool: "engine_set_process_instance_suspension",
    engine: engineId,
    target: (args) => args.processInstanceId,
    resetOn: data,
    available: isActionable,
  })

  // The route's engine: a write never reaches the default engine.
  const where: WriteTarget = { engineId, environment: useEngineEnvironment(engineId) }
  const recovery = useIncidentRecovery(engineId, { resetOn: data, available: isActionable })
  const isSuspended =
    suspension.done.get(instanceId)?.args.suspended ?? data?.instance.suspended ?? false

  // The early returns exist for the type system only.
  function requestSuspendToggle() {
    if (!data) return
    suspension.run(
      { processInstanceId: data.instance.id, suspended: !isSuspended, engine: engineId },
      {
        confirm: suspensionConfirmation(t, !isSuspended, data.instance, where),
        feedback: writeFeedback.suspension(
          t,
          instanceName(data.instance.id, data.instance.businessKey),
          !isSuspended,
        ),
      },
    )
  }

  const requestCancel = () => request(where)

  return {
    engineId,
    isSuspended,
    cancelled,
    isActionable,
    canCompleteTasks: isActionable && !isSuspended,
    canSuspend: suspension.allowed,
    canCancel: cancel.allowed,
    isMutatingInstance: suspension.pending() || cancel.pending(),
    recovery,
    suspension,
    cancel,
    requestSuspendToggle,
    requestCancel,
  }
}

export type InstanceActions = ReturnType<typeof useInstanceActions>
