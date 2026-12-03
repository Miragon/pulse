import type {
  ElementInstanceView,
  JobView,
  MessageSubscriptionView,
  UserTaskView,
} from "../rest/index.js"

const DONE_JOBS: ReadonlySet<string> = new Set(["COMPLETED", "CANCELED", "ERROR_THROWN"])
const OWN_JOBS: ReadonlySet<string> = new Set(["BPMN_ELEMENT", "AD_HOC_SUB_PROCESS"])
const WAITS_FOR_THE_EVENTS_AFTER_IT = "EVENT_BASED_GATEWAY"

export interface MemberWaitRows {
  readonly jobs: readonly JobView[]
  readonly tasks: readonly UserTaskView[]
  readonly subscriptions: readonly MessageSubscriptionView[]
}

export class WaitsByElement {
  private readonly openJobs = new Map<string, JobView[]>()
  private readonly firstTasks = new Map<string, UserTaskView>()
  private readonly subscriptions = new Map<string, MessageSubscriptionView[]>()

  constructor({ jobs, tasks, subscriptions }: MemberWaitRows) {
    for (const job of jobs) {
      if (job.elementInstanceKey !== undefined && !DONE_JOBS.has(job.state)) {
        WaitsByElement.add(this.openJobs, job.elementInstanceKey, job)
      }
    }
    for (const task of tasks) {
      if (!this.firstTasks.has(task.elementInstanceKey)) {
        this.firstTasks.set(task.elementInstanceKey, task)
      }
    }
    for (const subscription of subscriptions) {
      WaitsByElement.add(this.subscriptions, subscription.elementInstanceKey, subscription)
    }
  }

  taskOf(elementInstanceKey: string): UserTaskView | undefined {
    return this.firstTasks.get(elementInstanceKey)
  }

  jobOf(elementInstanceKey: string): JobView | undefined {
    const open = this.openJobs.get(elementInstanceKey) ?? []
    return open.find((job) => job.kind === undefined || OWN_JOBS.has(job.kind)) ?? open[0]
  }

  subscriptionOf(element: ElementInstanceView): MessageSubscriptionView | undefined {
    return this.subscriptions
      .get(element.key)
      ?.find(
        (subscription) =>
          subscription.elementId === element.elementId ||
          element.type === WAITS_FOR_THE_EVENTS_AFTER_IT,
      )
  }

  private static add<Row>(rows: Map<string, Row[]>, key: string, row: Row): void {
    const listed = rows.get(key)
    if (listed === undefined) {
      rows.set(key, [row])
    } else {
      listed.push(row)
    }
  }
}
