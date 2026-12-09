import { useT } from "../../messages/use-t.js"
import { useEngineAction } from "../lib/engine-action.js"
import { useEngineEnvironment } from "../lib/engine-context.js"
import {
  type ExternalTaskRetryArgs,
  type IncidentArgs,
  type JobRetryArgs,
  type RecoverableIncident,
  type RemedyActions,
  type RowAction,
  remedyOf,
} from "./incident-remedies.js"

export type { RecoverableIncident, RowAction }

/**
 * The writes of an incident's remedy (`remedyOf`), each gated by the deployment and the engine:
 * resolve, a job's or an external task's retries on Camunda 7, the contract's retry on a cluster
 * (#842 S6). Success marks drop on `resetOn`, since only fresh data can say a row is cleared. A
 * cluster's retry resolved its incident for good, and the cluster never opens it again under its
 * key (a job that fails again raises a new one): its mark holds while the cluster's lists, a few
 * seconds behind its writes, still show the incident open (as exported), so no second retry is
 * offered on it, and goes with the row once fresh data no longer lists it.
 */
function useRemedyActions(
  engineId: string | undefined,
  { resetOn, available }: { resetOn: unknown; available: boolean },
): RemedyActions {
  const gate = { engine: engineId, resetOn, available }
  const byIncident = (args: IncidentArgs) => args.incidentId
  return {
    resolve: useEngineAction<IncidentArgs>({
      tool: "engine_resolve_incident",
      target: byIncident,
      ...gate,
    }),
    jobRetry: useEngineAction<JobRetryArgs>({
      tool: "engine_set_job_retries",
      target: (args) => args.jobId,
      ...gate,
    }),
    taskRetry: useEngineAction<ExternalTaskRetryArgs>({
      tool: "engine_set_external_task_retries",
      target: (args) => args.externalTaskId,
      ...gate,
    }),
    incidentRetry: useEngineAction<IncidentArgs>({
      tool: "engine_retry_incident",
      target: byIncident,
      ...gate,
      resetOn: engineId,
    }),
  }
}

/**
 * The remedy of each incident a view lists (`remedyOf`): its control, its progress, its outcome.
 * Resolve and a cluster's retry ask first, a Camunda 7 retry runs at once.
 */
export function useIncidentRecovery(
  engineId: string | undefined,
  { resetOn, available = true }: { resetOn: unknown; available?: boolean },
) {
  const t = useT()
  const place = { t, engineId, environment: useEngineEnvironment(engineId) }
  const actions = useRemedyActions(engineId, { resetOn, available })
  const remedy = (incident: RecoverableIncident) => remedyOf(incident, actions, place)

  return {
    resolve: actions.resolve,
    /** A cluster's retry, which its dialog confirms. */
    incidentRetry: actions.incidentRetry,
    /** Null when the incident type, toolset or state offers none. */
    actionFor(incident: RecoverableIncident): RowAction | null {
      const found = remedy(incident)
      return found?.action.allowed ? found.kind : null
    },
    /** Until the feed refetches; a cluster's retry while the incident's row stays (as exported). */
    isDone(incident: RecoverableIncident): boolean {
      const found = remedy(incident)
      return found !== null && found.action.done.has(found.target)
    },
    isPending(incident: RecoverableIncident): boolean {
      const found = remedy(incident)
      return found !== null && found.action.pending(found.target)
    },
    errorOf(incident: RecoverableIncident): string | null {
      const found = remedy(incident)
      return found ? found.action.error(found.target) : null
    },
    /** Its toast or its dialog said the failure aloud: the row's line shows it on screen only. */
    errorSaid(incident: RecoverableIncident): boolean {
      const found = remedy(incident)
      return found ? found.action.errorSaid(found.target) : false
    },
    act(incident: RecoverableIncident) {
      remedy(incident)?.start()
    },
  }
}

export type IncidentRecoveryState = ReturnType<typeof useIncidentRecovery>
