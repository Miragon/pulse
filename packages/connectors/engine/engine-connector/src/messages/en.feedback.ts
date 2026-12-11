import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"

/** The toasts of `useEngineAction` (U9); the kit's `useActionFeedback` adds why and what to do. */
export const enFeedback: MessageCatalog = {
  "feedback.jobRetried": "Job for instance {instance} retried",
  "feedback.jobRetryFailed": "Couldn't retry the job for instance {instance}",
  "feedback.externalTaskRetried": "External task for instance {instance} retried",
  "feedback.externalTaskRetryFailed": "Couldn't retry the external task for instance {instance}",
  "feedback.incidentRetried":
    "Incident in instance {instance} retried. The cluster's lists show it a few seconds later.",
  "feedback.incidentRetryFailed": "Couldn't retry the incident in instance {instance}",
  "feedback.incidentResolved": "Incident in instance {instance} marked as resolved",
  "feedback.incidentResolveFailed": "Couldn't mark the incident as resolved in instance {instance}",
  "feedback.instanceCancelled": "Instance {instance} cancelled",
  "feedback.clusterInstanceCancelled":
    "Instance {instance} cancelled. The cluster's lists show it a few seconds later.",
  "feedback.instanceCancelFailed": "Couldn't cancel instance {instance}",
  "feedback.instanceSuspended": "Instance {instance} suspended",
  "feedback.instanceSuspendFailed": "Couldn't suspend instance {instance}",
  "feedback.instanceActivated": "Instance {instance} activated",
  "feedback.instanceActivateFailed": "Couldn't activate instance {instance}",
  "feedback.variableSaved": "Variable {name} saved",
  "feedback.clusterVariableSaved":
    "Variable {name} saved in instance {instance}. The cluster's lists show it a few seconds later.",
  "feedback.variableSaveFailed": "Couldn't save variable {name}",
  "feedback.clusterVariableSaveFailed": "Couldn't save variable {name} in instance {instance}",
  "feedback.taskCompleted": "Task {name} completed",
  "feedback.taskReturned": "Task {name} handed back to {owner}",
  "feedback.taskReturnedUnassigned": "Task {name} handed back, now unassigned",
  "feedback.taskCompleteFailed": "Couldn't complete task {name}",
}
