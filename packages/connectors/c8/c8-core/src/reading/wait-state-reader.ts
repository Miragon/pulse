import {
  ElementId,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  JobId,
  TaskId,
  type WaitState,
} from "@miragon/pulse-engine-core"
import { BpmnText } from "../mapping/bpmn-text.js"
import { JobWorkerTasks } from "../mapping/job-worker-tasks.js"
import {
  Present,
  type ElementInstanceView,
  type IncidentView,
  type InstanceView,
  type JobView,
  type UserTaskView,
} from "../rest/index.js"
import type { Diagrams } from "./diagrams.js"
import { WaitsByElement, type MemberWaitRows } from "./waits-by-element.js"

export interface MemberReads extends MemberWaitRows {
  readonly instance: InstanceView
  readonly active: readonly ElementInstanceView[]
}

type WaitBase = Pick<WaitState, "instanceId" | "elementId" | "elementName" | "since" | "incidentId">

const NO_WAIT_OF_ITS_OWN: ReadonlySet<string> = new Set([
  "PROCESS",
  "SUB_PROCESS",
  "EVENT_SUB_PROCESS",
  "AD_HOC_SUB_PROCESS",
  "AD_HOC_SUB_PROCESS_INNER_INSTANCE",
  "MULTI_INSTANCE_BODY",
  "CALL_ACTIVITY",
  "SEQUENCE_FLOW",
])

export class WaitStateReader {
  constructor(private readonly diagrams: Diagrams) {}

  async of(reads: MemberReads, incidents: readonly IncidentView[]): Promise<WaitState[]> {
    const byElement = new WaitsByElement(reads)
    const waits = WaitStateReader.processWaitOf(reads.instance, incidents, byElement)
    for (const element of reads.active) {
      const wait = await this.waitOf(element, reads.instance, byElement)
      if (wait !== undefined) {
        waits.push(wait)
      }
    }
    return waits
  }

  private async waitOf(
    element: ElementInstanceView,
    instance: InstanceView,
    byElement: WaitsByElement,
  ): Promise<WaitState | undefined> {
    const base = WaitStateReader.baseOf(element, instance)
    const task = byElement.taskOf(element.key)
    if (task !== undefined) {
      return WaitStateReader.taskWaitOf(base, task)
    }
    const job = byElement.jobOf(element.key)
    if (job !== undefined) {
      return WaitStateReader.jobWaitOf(base, job)
    }
    if (NO_WAIT_OF_ITS_OWN.has(element.type)) {
      return element.incidentKey === undefined
        ? undefined
        : { ...base, kind: "other", description: element.type }
    }
    return this.subscribedOrCatching(element, base, instance, byElement)
  }

  private async subscribedOrCatching(
    element: ElementInstanceView,
    base: WaitBase,
    instance: InstanceView,
    byElement: WaitsByElement,
  ): Promise<WaitState> {
    const subscription = byElement.subscriptionOf(element)
    if (subscription !== undefined) {
      return {
        ...base,
        kind: "message",
        ...Present.fields({
          messageName: subscription.messageName,
          correlationKey: subscription.correlationKey,
        }),
      }
    }
    const xml = await this.diagrams.xml(instance.definitionKey)
    const kind = xml === undefined ? undefined : BpmnText.catchKind(xml, element.elementId)
    return kind === undefined
      ? { ...base, kind: "other", description: element.type }
      : { ...base, kind }
  }

  private static taskWaitOf(base: WaitBase, task: UserTaskView): WaitState {
    return {
      ...base,
      kind: "userTask",
      ...Present.fields({
        assignee: task.assignee,
        dueAt: WaitStateReader.timestampOf(task.dueDate),
        taskId: task.key === undefined ? undefined : TaskId(task.key),
        createdAt: WaitStateReader.timestampOf(task.createdAt),
        priority: task.priority,
      }),
    }
  }

  private static jobWaitOf(base: WaitBase, job: JobView): WaitState {
    if (JobWorkerTasks.holds(job)) {
      return {
        ...base,
        kind: "userTask",
        taskId: TaskId(job.key),
        ...Present.fields({
          assignee: job.assignee,
          dueAt: JobWorkerTasks.dueAtOf(job.dueDate),
          createdAt: WaitStateReader.timestampOf(job.createdAt),
        }),
      }
    }
    return {
      ...base,
      kind: "workerTask",
      taskType: job.type,
      jobId: JobId(job.key),
      ...Present.fields({ retriesLeft: job.retries }),
    }
  }

  private static processWaitOf(
    instance: InstanceView,
    incidents: readonly IncidentView[],
    byElement: WaitsByElement,
  ): WaitState[] {
    const job = byElement.jobOf(instance.key)
    if (job === undefined) {
      return []
    }
    const incident = incidents.find((candidate) => candidate.jobKey === job.key)
    return [
      {
        instanceId: InstanceId(instance.key),
        elementId: ElementId(instance.bpmnProcessId),
        kind: "workerTask",
        taskType: job.type,
        jobId: JobId(job.key),
        ...Present.fields({
          elementName: instance.definitionName,
          since: WaitStateReader.timestampOf(job.createdAt),
          incidentId: incident === undefined ? undefined : IncidentId(incident.key),
          retriesLeft: job.retries,
        }),
      },
    ]
  }

  private static timestampOf(value: string | undefined): IsoTimestamp | undefined {
    return value === undefined ? undefined : IsoTimestamp(value)
  }

  private static baseOf(element: ElementInstanceView, instance: InstanceView): WaitBase {
    return {
      instanceId: InstanceId(instance.key),
      elementId: ElementId(element.elementId),
      since: IsoTimestamp(element.startedAt),
      ...Present.fields({
        elementName: element.name,
        incidentId: element.incidentKey === undefined ? undefined : IncidentId(element.incidentKey),
      }),
    }
  }
}
