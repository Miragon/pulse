/**
 * The keys a user task adds to the cockpit's instance (#841, slice U5), per branch: on a Camunda 8
 * cluster its open task names the task the contract's task search lists for the instance (its key,
 * its creation, its priority) and its wait names that key and priority beside the other keys of a
 * wait, which a wait of another kind leaves out; on Camunda 7 the instance's builder
 * (instance-detail-data.ts) keeps its keys: no waits, an open task as its `/task` row names it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { InstanceId } from "@miragon/pulse-engine-core"
import { getTasks } from "@miragon/pulse-c7-client/sdk"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_INSTANCE_DETAIL_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { InstanceDetailData } from "../../view-models.js"
import { buildInstanceDetailData } from "../instance-detail-data.js"

vi.mock("@miragon/pulse-c7-client/sdk", () => ({
  getActivityInstanceTree: vi.fn().mockResolvedValue({ activityId: "root" }),
  getHistoricProcessInstance: vi.fn().mockResolvedValue({ id: "p1", startTime: null }),
  getIncidents: vi.fn().mockResolvedValue([]),
  getIncidentsCount: vi.fn().mockResolvedValue({ count: 0 }),
  getProcessDefinitionBpmn20Xml: vi.fn().mockResolvedValue({ bpmn20Xml: "<xml/>" }),
  getProcessInstance: vi.fn().mockResolvedValue({ id: "p1", definitionId: "K1:3:dep" }),
  getProcessInstanceVariables: vi.fn().mockResolvedValue({}),
  getTasks: vi.fn(),
  getTasksCount: vi.fn().mockResolvedValue({ count: 1 }),
}))

vi.mock("../../lib/bpmn/task-form-schema.js", () => ({
  buildTaskFormSchema: vi.fn().mockResolvedValue({ taskId: "t1", fields: [] }),
}))

/** The keys of a wait of the cockpit's instance of a cluster, a user task's two besides. */
const WAIT_KEYS = [
  "assignee",
  "calledInstanceId",
  "detail",
  "dueAt",
  "elementId",
  "elementName",
  "kind",
  "retriesLeft",
  "since",
]

/** The keys of an open task of the cockpit's instance, on either dialect. */
const OPEN_TASK_KEYS = [
  "assignee",
  "created",
  "description",
  "due",
  "formSchema",
  "id",
  "name",
  "priority",
  "processDefinitionId",
  "processInstanceId",
  "taskDefinitionKey",
]

const sortedKeys = (value: object) => Object.keys(value).sort()

describe("the cockpit's instance of a Camunda 8 cluster", () => {
  it("names its open task's key, creation and priority as the task search lists them", async () => {
    const runtime = worldRuntime()
    const instanceId = "fake-ORD-1001"
    const server = clusterServer(() => worldRuntime())
    const data = (await server.call(ENGINE_INSTANCE_DETAIL_DATA, {
      processInstanceId: instanceId,
    })) as unknown as InstanceDetailData
    const { items } = await runtime.searchOpenTasks(
      { instanceId: InstanceId(instanceId) },
      { limit: 50 },
    )
    const [task] = items

    expect(data.openTasks.map(sortedKeys)).toEqual([OPEN_TASK_KEYS])
    expect(data.openTasks[0]).toMatchObject({
      id: task?.id,
      created: task?.createdAt,
      priority: task?.priority,
    })
    const waits = data.waits ?? []
    const review = waits.find((wait) => wait.kind === "userTask")
    expect(review && sortedKeys(review)).toEqual([...WAIT_KEYS, "priority", "taskId"].sort())
    expect(review).toMatchObject({ taskId: task?.id, since: task?.createdAt, priority: 50 })
    for (const wait of waits.filter(({ kind }) => kind !== "userTask")) {
      expect(sortedKeys(wait)).toEqual(WAIT_KEYS)
    }
  })
})

describe("the cockpit's instance on Camunda 7", () => {
  beforeEach(() => {
    vi.mocked(getTasks).mockResolvedValue([
      {
        id: "t1",
        name: "Review order",
        assignee: null,
        created: "2026-10-21T08:00:00.000+0000",
        due: null,
        priority: 50,
        description: null,
        taskDefinitionKey: "Task_1",
        processDefinitionId: "K1:3:dep",
        processInstanceId: "p1",
      },
    ] as never)
  })

  it("keeps its keys: no waits, an open task as its row names it", async () => {
    const client = { get: vi.fn() } as unknown as Parameters<typeof buildInstanceDetailData>[0]

    const data = await buildInstanceDetailData(client, "prod", { processInstanceId: "p1" })

    expect(data).not.toHaveProperty("waits")
    expect(data.openTasks.map(sortedKeys)).toEqual([OPEN_TASK_KEYS])
    expect(data.openTasks[0]).toMatchObject({ id: "t1", priority: 50 })
  })
})
