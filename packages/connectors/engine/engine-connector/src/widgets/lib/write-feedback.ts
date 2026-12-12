import { shortId } from "@miragon/pulse-ui"
import type { T } from "../../messages/use-t.js"
import type { TaskCompletion } from "../../lib/shared/task-completion.js"
import type { TargetLine, WriteFeedback } from "./engine-action.js"

/** The business key is what people search for; else the short id. */
export function instanceName(id: string, businessKey?: string | null): string {
  return businessKey || shortId(id)
}

/** #322 U13: never a bare UUID that wraps over two lines. */
export function instanceTargetLines(
  t: T,
  id: string,
  businessKey?: string | null,
): [TargetLine, ...TargetLine[]] {
  const instance: TargetLine = [t("confirmDialog.instance"), shortId(id)]
  return businessKey ? [[t("confirmDialog.businessKey"), businessKey], instance] : [instance]
}

/** U9: in one place, so the same write says the same thing on every surface. */
export const writeFeedback = {
  jobRetry: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.jobRetried", { instance }),
    failure: t("feedback.jobRetryFailed", { instance }),
  }),
  externalTaskRetry: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.externalTaskRetried", { instance }),
    failure: t("feedback.externalTaskRetryFailed", { instance }),
  }),
  /** A cluster's retry: its lists show the change once the cluster has exported it. */
  incidentRetry: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.incidentRetried", { instance }),
    failure: t("feedback.incidentRetryFailed", { instance }),
  }),
  resolve: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.incidentResolved", { instance }),
    failure: t("feedback.incidentResolveFailed", { instance }),
  }),
  cancel: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.instanceCancelled", { instance }),
    failure: t("feedback.instanceCancelFailed", { instance }),
  }),
  /** A cluster's cancel (#842 S8): its lists show it once the cluster has exported it. */
  clusterCancel: (t: T, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.clusterInstanceCancelled", { instance }),
    failure: t("feedback.instanceCancelFailed", { instance }),
  }),
  suspension: (t: T, instance: string, suspend: boolean): WriteFeedback<unknown> =>
    suspend
      ? {
          success: t("feedback.instanceSuspended", { instance }),
          failure: t("feedback.instanceSuspendFailed", { instance }),
        }
      : {
          success: t("feedback.instanceActivated", { instance }),
          failure: t("feedback.instanceActivateFailed", { instance }),
        },
  /**
   * A variable's change, which asks nothing on either dialect: its toast names the instance too,
   * which no dialog named before.
   */
  variable: (t: T, name: string, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.variableSaved", { name, instance }),
    failure: t("feedback.variableSaveFailed", { name, instance }),
  }),
  /** A cluster's variable change (#842 S9): its lists show it once the cluster has exported it. */
  clusterVariable: (t: T, name: string, instance: string): WriteFeedback<unknown> => ({
    success: t("feedback.clusterVariableSaved", { name, instance }),
    failure: t("feedback.variableSaveFailed", { name, instance }),
  }),
  /** A delegated task is resolved back to its owner, not completed; without one it is unassigned. */
  completeTask: (t: T, name: string): WriteFeedback<TaskCompletion> => ({
    success: (result) => {
      if (result?.outcome !== "resolved") return t("feedback.taskCompleted", { name })
      return result.assignee
        ? t("feedback.taskReturned", { name, owner: result.assignee })
        : t("feedback.taskReturnedUnassigned", { name })
    },
    failure: t("feedback.taskCompleteFailed", { name }),
  }),
}
