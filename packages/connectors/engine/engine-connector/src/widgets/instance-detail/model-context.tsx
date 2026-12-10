import type { EngineDialect, InstanceDetailData } from "../../view-models.js"
import { useClusterCancelRuns, useRetryRuns } from "../lib/engine-action.js"
import { useHandOff, type ViewContext } from "../lib/hand-off.js"
import { HostModelContext } from "@miragon/pulse-widget-shell/widgets"

/** `unconfirmed`: the instance may have ended since the shown read. */
type InstanceState = "cancelled" | "ended" | "unconfirmed" | "suspended" | "running"

/** What the model hears of a cluster's instance: read-only, or one that takes the contract's writes. */
const CLUSTER_READ_ONLY =
  "The operator is viewing one process instance on a Camunda 8 cluster, which Pulse reads and never changes."
const CLUSTER_RETRIES =
  "The operator is viewing one process instance on a Camunda 8 cluster, where Pulse retries an incident of a job without retries or sets an instance's own variable, and changes nothing else."
const CLUSTER_CANCELS =
  "The operator is viewing one process instance on a Camunda 8 cluster, where Pulse retries an incident of a job without retries, sets an instance's own variable or cancels a root instance, and changes nothing else."

/**
 * The instance the operator is looking at; its writes only as far as the deployment has them. On
 * a Camunda 8 cluster (`dialect` c8) the model hears that Pulse reads it and never changes it, or,
 * where the retry runs on it (#842 S6), that it retries an incident and sets a variable there
 * (S9) and nothing else, as the cockpit's own context says it, and a lower bound of its incidents
 * as one.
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
  cluster: { dialect: EngineDialect; atLeast: boolean; writable: boolean; cancels: boolean } | null
}): ViewContext {
  return {
    summary:
      cluster === null
        ? "The operator is viewing one process instance."
        : cluster.writable
          ? cluster.cancels
            ? CLUSTER_CANCELS
            : CLUSTER_RETRIES
          : CLUSTER_READ_ONLY,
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
            readOnly: !cluster.writable,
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
  /**
   * The engine's dialect; a Camunda 8 cluster's view says it is read-only, or, where the retry runs
   * on it, that Pulse retries an incident and sets a variable there and nothing else.
   */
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
  const writable = useRetryRuns(engineId, dialect)
  const cancels = useClusterCancelRuns(engineId, dialect)
  const cluster = dialect === "c8" ? { dialect, atLeast, writable, cancels } : null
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
