import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { page } from "../../support/fake-transport.js"
import { aloneWaiting, detailWith } from "../../support/instance-tree.js"
import { element, job } from "../../support/rows.js"

const USER_TASK_JOB = "io.camunda.zeebe:userTask"
const CREATED = "2026-11-05T10:00:01.250Z"

describe("the wait state of an instance at a user task", () => {
  test("names the Camunda user task's key, creation and priority from the user task search", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [element("10", "Review", "USER_TASK")],
        tasks: page([
          {
            elementInstanceKey: "10",
            userTaskKey: "2251799813685300",
            creationDate: CREATED,
            priority: 75,
            assignee: "demo",
          },
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates).toStrictEqual([
      {
        instanceId: "1",
        elementId: "Review",
        elementName: "Review name",
        since: "2026-11-05T10:00:00.000Z",
        kind: "userTask",
        assignee: "demo",
        taskId: "2251799813685300",
        createdAt: CREATED,
        priority: 75,
      },
    ])
  })

  test("names none of them where the task's row names none", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [element("10", "Review", "USER_TASK")],
        tasks: page([
          { elementInstanceKey: "10", userTaskKey: null, creationDate: null, priority: null },
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates.map((wait) => wait.kind)).toEqual(["userTask"])
    for (const key of ["taskId", "createdAt", "priority"]) {
      expect(Object.keys(detail?.waitStates[0] ?? {})).not.toContain(key)
    }
  })

  test("names a job-worker user task by its job's key and creation, and no priority", async () => {
    const { reader } = detailWith(
      aloneWaiting({
        active: [element("10", "Approve", "USER_TASK"), element("11", "Record", "USER_TASK")],
        jobs: page([
          job("50", "10", { type: USER_TASK_JOB, retries: 1, creationTime: CREATED, priority: 7 }),
          job("51", "11", { type: USER_TASK_JOB, retries: 1 }),
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates).toEqual([
      expect.objectContaining({ elementId: "Approve", taskId: "50", createdAt: CREATED }),
      expect.objectContaining({ elementId: "Record", taskId: "51" }),
    ])
    expect(Object.keys(detail?.waitStates[0] ?? {})).not.toContain("priority")
    expect(Object.keys(detail?.waitStates[1] ?? {})).not.toContain("createdAt")
  })
})
