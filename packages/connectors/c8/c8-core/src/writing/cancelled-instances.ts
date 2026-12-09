import { InstanceSummaries } from "../mapping/instance-summaries.js"
import type { InstanceView } from "../rest/index.js"
import { C8WriteError } from "./c8-write-error.js"

const ENDED: ReadonlySet<string> = new Set(["completed", "terminated"])
const SEARCH_LAGS =
  "The cluster's search shows a change a few seconds late, so refresh to see the instance's state."

export class CancelledInstances {
  static checked(instanceId: string, reason: string): void {
    if (reason.trim() === "") {
      throw CancelledInstances.rejected(
        `A cancel of instance ${instanceId} needs a reason, so Pulse cancelled nothing.`,
      )
    }
  }

  static ensureRoot(instanceId: string, view: InstanceView | undefined): void {
    if (view === undefined || ENDED.has(InstanceSummaries.stateOf(view))) {
      throw CancelledInstances.rejected(
        `Instance ${instanceId} is not running on this cluster, so Pulse cancelled nothing.`,
      )
    }
    if (view.parentKey !== undefined) {
      const root = view.rootKey ?? view.parentKey
      throw new C8WriteError(
        "rejected",
        `Instance ${instanceId} was called by root instance ${root}, and a cluster cancels a root instance alone, so Pulse cancelled nothing.`,
        {
          mayHaveApplied: false,
          hint: `Cancel root instance ${root}: the instances it called end with it.`,
        },
      )
    }
  }

  static bodyOf(operationReference: number): string {
    return `{"operationReference":${String(operationReference)}}`
  }

  static ended(instanceId: string, failed: C8WriteError): C8WriteError {
    return new C8WriteError(
      "rejected",
      `Instance ${instanceId} ended before the cancel reached it, though the cluster's search still showed it running. Pulse cancelled nothing.`,
      { mayHaveApplied: false, hint: SEARCH_LAGS, cause: failed },
    )
  }

  private static rejected(message: string): C8WriteError {
    return new C8WriteError("rejected", message, { mayHaveApplied: false })
  }
}
