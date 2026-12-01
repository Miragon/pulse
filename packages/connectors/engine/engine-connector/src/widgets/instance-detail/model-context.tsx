import type { EngineDialect, InstanceDetailData } from "../../view-models.js"
import { useHandOff, type ViewContext } from "../lib/hand-off.js"
import { HostModelContext } from "@miragon/pulse-widget-shell/widgets"

/** `unconfirmed`: the instance may have ended since the shown read. */
type InstanceState = "cancelled" | "ended" | "unconfirmed" | "suspended" | "running"

/**
 * The instance the operator is looking at; its writes only as far as the deployment has them. On
 * a Camunda 8 cluster (`dialect` c8), which Pulse reads and never changes, the model hears so, as
 * the cockpit's own context says it, and a lower bound of its incidents as one.
 */
function describeInstance({
  instance,
  engineId,
  state,
  openIncidentCount,
  callerInstanceId,
  cluster,
}: {
  instance: InstanceDetailData["instance"]
  engineId: string | undefined
  state: InstanceState
  openIncidentCount: number
  callerInstanceId: string | null
  cluster: { dialect: EngineDialect; atLeast: boolean } | null
}): ViewContext {
  return {
    summary:
      cluster === null
        ? "The operator is viewing one process instance."
        : "The operator is viewing one process instance on a Camunda 8 cluster, which Pulse reads and never changes.",
    ids: {
      engine: engineId,
      processInstanceId: instance.id,
      processDefinitionId: instance.definitionId,
      // The instance that called this one at a call activity, where the history names it.
      superProcessInstanceId: callerInstanceId ?? undefined,
    },
    facts: {
      state,
      openRootIncidents: openIncidentCount,
      ...(cluster === null
        ? {}
        : {
            dialect: cluster.dialect,
            readOnly: true,
            ...(cluster.atLeast ? { openRootIncidentsAtLeast: true } : {}),
          }),
    },
    untrusted: [{ label: "businessKey", text: instance.businessKey }],
  }
}

export function InstanceModelContext({
  instance,
  engineId,
  cancelled,
  unconfirmed,
  isSuspended,
  openIncidentCount,
  callerInstanceId = null,
  dialect,
  atLeast = false,
}: {
  instance: InstanceDetailData["instance"]
  engineId: string | undefined
  cancelled: boolean
  unconfirmed: boolean
  isSuspended: boolean
  openIncidentCount: number
  callerInstanceId?: string | null
  /** The engine's dialect; a Camunda 8 cluster's view says it is read-only. */
  dialect?: EngineDialect | undefined
  /** `openIncidentCount` is a lower bound (a cluster cut the incidents of the tree). */
  atLeast?: boolean
}) {
  const { context } = useHandOff()
  const state: InstanceState = cancelled
    ? "cancelled"
    : instance.ended
      ? "ended"
      : unconfirmed
        ? "unconfirmed"
        : isSuspended
          ? "suspended"
          : "running"
  const cluster = dialect === "c8" ? { dialect, atLeast } : null
  return (
    <HostModelContext
      content={context(
        describeInstance({
          instance,
          engineId,
          state,
          openIncidentCount,
          callerInstanceId,
          cluster,
        }),
      )}
    >
      {null}
    </HostModelContext>
  )
}
