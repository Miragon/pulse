import type { WaitState } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { Diagrams } from "../../../src/reading/diagrams.js"
import { WaitStateReader } from "../../../src/reading/wait-state-reader.js"
import type {
  ElementInstanceView,
  InstanceView,
  JobView,
  MessageSubscriptionView,
  UserTaskView,
} from "../../../src/rest/index.js"
import { clientWith } from "../../support/fake-transport.js"
import { STARTED_AT } from "../../support/rows.js"

const ELEMENTS_OF_EACH_KIND = 500

const INSTANCE: InstanceView = {
  key: "1",
  definitionKey: "100",
  bpmnProcessId: "order",
  version: 1,
  state: "ACTIVE",
  hasIncident: false,
}

function countingRowReads<Row extends object>(rows: readonly Row[]) {
  let reads = 0
  const proxy = new Proxy(rows, {
    get(target, property, receiver) {
      if (typeof property === "string" && /^\d+$/.test(property)) {
        reads += 1
      }
      return Reflect.get(target, property, receiver) as unknown
    },
  })
  return { rows: proxy, reads: () => reads }
}

const activeOfKind = (kind: number, type: string): ElementInstanceView[] =>
  Array.from({ length: ELEMENTS_OF_EACH_KIND }, (_, n) => ({
    key: String(10_000 * (kind + 1) + n),
    elementId: `${type}_${String(n)}`,
    type,
    state: "ACTIVE",
    startedAt: STARTED_AT,
  }))

const jobOf = (key: string, type: string, state: string, kind: string): JobView => ({
  key: `${key}-${type}`,
  type,
  state,
  kind,
  elementInstanceKey: key,
})

const doneJobListenerJobThenOwnJob = (elements: readonly ElementInstanceView[]): JobView[] =>
  elements.flatMap(({ key }) => [
    jobOf(key, "done", "COMPLETED", "BPMN_ELEMENT"),
    jobOf(key, "audit", "CREATED", "EXECUTION_LISTENER"),
    jobOf(key, `charge-${key}`, "CREATED", "BPMN_ELEMENT"),
  ])

function whatItWaitsFor(wait: WaitState): string | undefined {
  switch (wait.kind) {
    case "userTask":
      return wait.assignee
    case "workerTask":
      return wait.taskType
    case "message":
      return wait.messageName
    default:
      return undefined
  }
}

describe("the wait states of an instance of many active elements", () => {
  test("read each job, user task and message subscription once, not once per element", async () => {
    const [review, charge, receive] = [
      activeOfKind(0, "USER_TASK"),
      activeOfKind(1, "SERVICE_TASK"),
      activeOfKind(2, "RECEIVE_TASK"),
    ]
    const jobs = countingRowReads(doneJobListenerJobThenOwnJob(charge))
    const tasks = countingRowReads<UserTaskView>(
      review.map(({ key }) => ({ elementInstanceKey: key, assignee: `user-${key}` })),
    )
    const subscriptions = countingRowReads<MessageSubscriptionView>(
      receive.map(({ key, elementId }) => ({
        elementInstanceKey: key,
        elementId,
        messageName: `paid-${key}`,
      })),
    )
    const reader = new WaitStateReader(new Diagrams(clientWith([]).client))

    const waits = await reader.of(
      {
        instance: INSTANCE,
        active: [...review, ...charge, ...receive],
        jobs: jobs.rows,
        tasks: tasks.rows,
        subscriptions: subscriptions.rows,
      },
      [],
    )

    expect(waits.map((wait) => [wait.kind, whatItWaitsFor(wait)])).toEqual([
      ...review.map(({ key }) => ["userTask", `user-${key}`]),
      ...charge.map(({ key }) => ["workerTask", `charge-${key}`]),
      ...receive.map(({ key }) => ["message", `paid-${key}`]),
    ])
    expect([jobs.reads(), tasks.reads(), subscriptions.reads()]).toEqual([
      3 * ELEMENTS_OF_EACH_KIND,
      ELEMENTS_OF_EACH_KIND,
      ELEMENTS_OF_EACH_KIND,
    ])
  })
})
