import type { EngineWidgetAction } from "../../tool-names.js"

export interface WritePolicy {
  /**
   * Query-key namespaces invalidated on success. A view whose subject the write removes is
   * left out on purpose: its refetch could only answer "not found".
   */
  invalidates: readonly string[]
  /** `useEngineAction` refuses to run these without a confirmation naming the target. */
  confirm: boolean
}

/** Includes the lists' per-row incident flag (`ProcessInstanceRow.hasIncident`). */
const INCIDENT_VIEWS = [
  "engine:process-incidents",
  "engine:activity-incidents",
  "engine:incidents",
  "engine:cluster-detail",
  "engine:health",
  "engine:jobs",
  "engine:instance-detail",
  "engine:process-instances",
  "engine:cockpit-overview",
] as const

const INSTANCE_LISTS = ["engine:process-instances", "engine:cockpit-overview"] as const

/** Where an instance's variables show: its views and its history. */
const VARIABLE_VIEWS = [
  "engine:instance-detail",
  "engine:incident-detail",
  "engine:instance-history",
  "engine:history-timeline",
] as const

function views(...namespaces: string[]): readonly string[] {
  return [...new Set(namespaces)]
}

/** A property of the write, never of its button, so two surfaces running the same tool agree. */
export const WRITE_POLICY: Record<EngineWidgetAction, WritePolicy> = {
  engine_set_job_retries: { invalidates: INCIDENT_VIEWS, confirm: false },
  engine_set_external_task_retries: { invalidates: INCIDENT_VIEWS, confirm: false },
  engine_resolve_incident: { invalidates: INCIDENT_VIEWS, confirm: true },
  // A cluster's retry (W7 of #842) asks first, unlike a job's retries: it sends two writes, the
  // job's retries and the incident's resolution, and a worker runs the job again.
  engine_retry_incident: { invalidates: INCIDENT_VIEWS, confirm: true },
  // Includes the jobs the next activities create and, after the last task, every running count.
  engine_complete_task: {
    invalidates: views(
      "engine:instance-detail",
      "engine:incident-detail",
      "engine:instance-history",
      "engine:history-timeline",
      "engine:jobs",
      "engine:process-incidents",
      "engine:health",
      ...INSTANCE_LISTS,
    ),
    confirm: false,
  },
  engine_set_process_instance_variable: { invalidates: VARIABLE_VIEWS, confirm: false },
  // A cluster's variable change (#842 S9) asks first, unlike Camunda 7's typed write: a cluster
  // keeps no type that would refuse a value of another kind, and its audit log keeps no client's
  // change by default, so the dialog names the variable, its new value and the instance.
  engine_change_variable: { invalidates: VARIABLE_VIEWS, confirm: true },
  engine_set_process_instance_suspension: {
    invalidates: views("engine:instance-detail", "engine:jobs", ...INSTANCE_LISTS),
    confirm: true,
  },
  // A cluster's cancel (#842 S8) asks first, as Camunda 7's: the instance reads anew, terminated
  // once the cluster exported it, and its view keeps the cancelled state until then.
  engine_cancel_process_instance: {
    invalidates: views(...INSTANCE_LISTS, ...INCIDENT_VIEWS),
    confirm: true,
  },
  // The instance is gone; its detail view keeps the cancelled state.
  engine_delete_process_instance: {
    invalidates: views(
      ...INSTANCE_LISTS,
      ...INCIDENT_VIEWS.filter((key) => key !== "engine:instance-detail"),
    ),
    confirm: true,
  },
}
