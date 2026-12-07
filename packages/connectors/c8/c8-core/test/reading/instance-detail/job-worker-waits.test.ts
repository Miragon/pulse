import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { page } from "../../support/fake-transport.js"
import { aloneWaiting, detailWith } from "../../support/instance-tree.js"
import { element, job } from "../../support/rows.js"

const USER_TASK_JOB = "io.camunda.zeebe:userTask"
const ASSIGNEE = "io.camunda.zeebe:assignee"
const DUE_DATE = "io.camunda.zeebe:dueDate"

describe("the wait states of an instance at a job-worker user task", () => {
  test("are user tasks with the assignee and the due date of the job's headers", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [element("10", "Approve", "USER_TASK")],
        jobs: page([
          job("50", "10", {
            type: USER_TASK_JOB,
            retries: 1,
            customHeaders: { [ASSIGNEE]: "demo", [DUE_DATE]: "2030-01-31T10:00Z", other: "x" },
          }),
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates).toStrictEqual([
      {
        instanceId: "1",
        elementId: "Approve",
        elementName: "Approve name",
        since: "2026-11-05T10:00:00.000Z",
        kind: "userTask",
        taskId: "50",
        assignee: "demo",
        dueAt: "2030-01-31T10:00:00.000Z",
      },
    ])
  })

  test("are user tasks without an assignee or a due date where the job's headers name none", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [
          element("10", "Record", "USER_TASK"),
          element("11", "File", "USER_TASK", { incidentKey: "8" }),
          element("12", "Check", "USER_TASK"),
        ],
        jobs: page([
          job("50", "10", { type: USER_TASK_JOB, customHeaders: {} }),
          job("51", "11", { type: USER_TASK_JOB, state: "FAILED", retries: 0 }),
          job("52", "12", { type: USER_TASK_JOB, customHeaders: null }),
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates.map((wait) => [wait.elementId, wait.kind, wait.incidentId])).toEqual([
      ["Record", "userTask", undefined],
      ["File", "userTask", "8"],
      ["Check", "userTask", undefined],
    ])
    for (const wait of detail?.waitStates ?? []) {
      expect(Object.keys(wait)).not.toContain("assignee")
      expect(Object.keys(wait)).not.toContain("dueAt")
      expect(Object.keys(wait)).not.toContain("retriesLeft")
    }
  })

  test("stay worker tasks at a listener job of the user task type and at a job of another type", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [element("10", "Approve", "USER_TASK"), element("11", "Charge", "SERVICE_TASK")],
        jobs: page([
          job("50", "10", { type: USER_TASK_JOB, kind: "EXECUTION_LISTENER" }),
          job("51", "11", { type: "charge", customHeaders: { [ASSIGNEE]: "demo" } }),
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates.map((wait) => [wait.elementId, wait.kind])).toEqual([
      ["Approve", "workerTask"],
      ["Charge", "workerTask"],
    ])
    expect(detail?.waitStates[0]).toMatchObject({ taskType: USER_TASK_JOB, retriesLeft: 3 })
  })
})
