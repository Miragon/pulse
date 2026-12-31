import type { WaitState } from "@miragon/pulse-engine-core"
import { Present } from "../rest/index.js"
import type { InspectedWait } from "./inspection-view.js"

type OwnFields = Omit<InspectedWait, "activityId" | "activityType">

export class InspectedWaits {
  static of(wait: WaitState, instanceId: string): InspectedWait {
    return {
      ...Present.fields({
        processInstanceId: wait.instanceId === instanceId ? undefined : wait.instanceId,
      }),
      activityId: wait.elementId,
      ...Present.fields({ activityName: wait.elementName }),
      activityType: null,
      ...Present.fields({
        attachedTo: wait.attachedToElementId,
        since: wait.since,
        incidentId: wait.incidentId,
      }),
      ...InspectedWaits.ownFieldsOf(wait),
    }
  }

  private static ownFieldsOf(wait: WaitState): OwnFields {
    const { kind } = wait
    switch (wait.kind) {
      case "userTask":
        return {
          kind,
          taskId: wait.taskId ?? null,
          ...Present.fields({ assignee: wait.assignee, due: wait.dueAt }),
        }
      case "workerTask":
        return {
          kind,
          jobId: null,
          taskType: wait.taskType,
          ...Present.fields({ retries: wait.retriesLeft }),
        }
      case "asyncContinuation":
        return { kind, jobId: null, ...Present.fields({ retries: wait.retriesLeft }) }
      case "timer":
        return { kind, jobId: null, ...Present.fields({ dueDate: wait.dueAt }) }
      case "message":
        return {
          kind,
          ...Present.fields({ eventName: wait.messageName, correlationKey: wait.correlationKey }),
        }
      case "signal":
        return { kind, ...Present.fields({ eventName: wait.signalName }) }
      case "other":
        return { kind, description: wait.description }
    }
  }
}
