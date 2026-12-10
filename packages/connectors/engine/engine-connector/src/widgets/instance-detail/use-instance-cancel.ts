import { ENGINE_CANCEL_PROCESS_INSTANCE } from "../../tool-names.js"
import type { InstanceDetailData } from "../../view-models.js"
import { useT, type T } from "../../messages/use-t.js"
import { useEngineAction, type ActionConfirmation, type TargetLine } from "../lib/engine-action.js"
import { engineTargetLines } from "../lib/engine-context.js"
import { instanceName, instanceTargetLines, writeFeedback } from "../lib/write-feedback.js"

/** A cancel's arguments: exported, since `useInstanceActions`' declaration names them. */
export interface CancelArgs extends Record<string, unknown> {
  processInstanceId: string
  engine?: string
  /** A cluster's cancel takes the reason the person gives in its dialog (W11 (a) of #842). */
  reason?: string
}

/** Where a write lands: the engine and its environment (#322 U4). */
export interface WriteTarget {
  engineId: string | undefined
  environment: string | null
}

/** #322 U13: business key, then short id. */
export function instanceLines(
  t: T,
  instance: InstanceDetailData["instance"],
  { engineId, environment }: WriteTarget,
): [TargetLine, ...TargetLine[]] {
  const lines = instanceTargetLines(t, instance.id, instance.businessKey)
  lines.push([t("confirmDialog.definition"), instance.definitionId])
  lines.push(...engineTargetLines(t, engineId, environment))
  return lines
}

/** Where a cancel lands: its engine and its instance, one key for each, as a variable's hold is. */
const placeOf = (engine: string | undefined, instanceId: string): string =>
  JSON.stringify([engine ?? null, instanceId])

/**
 * Camunda 7's deletes the instance with what it called; a cluster's (#842 S8) cancels a root
 * instance alone and asks the person for a reason, which Pulse's audit line keeps.
 */
function cancelConfirmation(
  t: T,
  instance: InstanceDetailData["instance"],
  where: WriteTarget,
  onCluster: boolean,
): ActionConfirmation {
  const asked: ActionConfirmation = {
    title: t("instanceDetail.confirmCancelTitle"),
    description: t("instanceDetail.confirmCancelDescription"),
    target: instanceLines(t, instance, where),
    confirmLabel: t("instanceDetail.cancelInstance"),
    keepLabel: t("instanceDetail.keepInstance"),
    destructive: true,
  }
  if (!onCluster) return asked
  return {
    ...asked,
    description: t("instanceDetail.confirmClusterCancelDescription"),
    reason: {
      label: t("instanceDetail.cancelReason"),
      hint: t("instanceDetail.cancelReasonHint"),
      required: t("instanceDetail.cancelReasonRequired"),
    },
  }
}

/**
 * The cancel of the instance on screen while it runs (`current`): Camunda 7's delete, or on a
 * cluster (`onCluster`) the contract's cancel (#842 S8), offered on a root instance alone, since a
 * cluster refuses to cancel a called one. No reset: a cancelled instance stays cancelled, also
 * while a cluster's read still shows it running, and the view stays mounted as it opens another
 * (Open caller), so its done mark is keyed by engine and instance.
 */
export function useInstanceCancel({
  engineId,
  data,
  current,
  onCluster,
}: {
  engineId: string
  data: InstanceDetailData | null
  current: boolean
  onCluster: boolean
}) {
  const t = useT()
  const keyed = {
    engine: engineId,
    target: (args: CancelArgs) => placeOf(args.engine, args.processInstanceId),
  }
  const deletion = useEngineAction<CancelArgs>({
    tool: "engine_delete_process_instance",
    ...keyed,
    available: current && !onCluster,
  })
  const clusterCancel = useEngineAction<CancelArgs>({
    tool: ENGINE_CANCEL_PROCESS_INSTANCE,
    ...keyed,
    available: current && onCluster && data?.callerInstanceId === null,
  })
  const cancel = onCluster ? clusterCancel : deletion
  const instance = data?.instance
  return {
    cancel,
    cancelled: instance !== undefined && cancel.done.has(placeOf(engineId, instance.id)),
    request: (where: WriteTarget): void => {
      if (instance === undefined) return
      const named = instanceName(instance.id, instance.businessKey)
      cancel.run(
        { processInstanceId: instance.id, engine: engineId },
        {
          confirm: cancelConfirmation(t, instance, where, onCluster),
          feedback: onCluster
            ? writeFeedback.clusterCancel(t, named)
            : writeFeedback.cancel(t, named),
        },
      )
    },
  }
}
