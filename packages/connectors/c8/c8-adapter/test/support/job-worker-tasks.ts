import { C8Runtime, type CamundaClient, RestCamundaClient } from "@miragon/pulse-c8-core"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import {
  BpmnProcessId,
  BulkOperationId,
  DefinitionId,
  ElementId,
  IncidentId,
  InstanceId,
  type TaskFilter,
  TenantId,
  type WaitState,
} from "@miragon/pulse-engine-core"
import {
  CASE,
  ConformanceKit,
  type SeededWorld,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import { InstanceScreen, ScreenJson } from "@miragon/pulse-screens/builder"
import { expect, test } from "vitest"
import { CamundaTransports } from "../../src/camunda-transports.js"
import { C8Adapter } from "../../src/index.js"
import { authorizationOf, type RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, deployModel, until } from "./seed-world.js"

const PROCESS = "pulse-refund"
const CHECK = "Activity_CheckRefund"
const APPROVE = "Activity_ApproveRefund"
const RECORD = "Activity_RecordRefund"
const USER_TASK_JOB = "io.camunda.zeebe:userTask"
const DUE_AT = "2030-01-31T10:00:00.000Z"
const SCOPE: TaskFilter = { bpmnProcessId: BpmnProcessId(PROCESS), tenantId: null }

interface Seeded {
  readonly definitionKey: string
  readonly waiting: InstanceId
  readonly canceled: InstanceId
}

type ClusterOf = () => RunningCluster

function runtimeOf(cluster: RunningCluster): C8Runtime {
  const runtime = new C8Adapter().runtime({ endpoint: cluster.url, credentials: cluster.reader })
  if (!(runtime instanceof C8Runtime)) {
    throw new Error("the C8 adapter builds no C8Runtime")
  }
  return runtime
}

function clientOf(cluster: RunningCluster): CamundaClient {
  const transports = new CamundaTransports(fetch, () => Date.now())
  return new RestCamundaClient(
    transports.of({ endpoint: cluster.url, credentials: cluster.reader }),
  )
}

async function start(calls: ClusterCalls, definitionKey: string): Promise<InstanceId> {
  const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
    "/process-instances",
    { processDefinitionKey: definitionKey, tenantId: DEFAULT_TENANT },
  )
  return InstanceId(processInstanceKey)
}

async function cancel(cluster: RunningCluster, instanceId: InstanceId): Promise<void> {
  const path = `/process-instances/${instanceId}/cancellation`
  const answer = await fetch(`${cluster.url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authorizationOf(cluster.seed)) },
    body: "{}",
  })
  if (!answer.ok) {
    throw new Error(`POST ${path}: HTTP ${String(answer.status)} ${await answer.text()}`)
  }
}

async function waitsOf(runtime: C8Runtime, instanceId: InstanceId) {
  const waits = (await runtime.getInstanceDetail(instanceId))?.waitStates ?? []
  return waits.length === 3 ? waits : undefined
}

async function seed(cluster: RunningCluster): Promise<Seeded> {
  const calls = new ClusterCalls(cluster.url, cluster.seed)
  const definitionKey = await deployModel(calls, "job-worker-task")
  const waiting = await start(calls, definitionKey)
  const canceled = await start(calls, definitionKey)
  const runtime = runtimeOf(cluster)
  await until(`the three waits of the refund to cancel`, () => waitsOf(runtime, canceled))
  await cancel(cluster, canceled)
  await until(`the refund's three open tasks, none of the canceled one`, async () => {
    const [left, all, jobs, waits] = await Promise.all([
      runtime.countOpenTasks({ instanceId: canceled }),
      runtime.countOpenTasks(SCOPE),
      runtime.searchJobs({ instanceId: waiting }, { limit: 10 }),
      waitsOf(runtime, waiting),
    ])
    const settled = left.count === 0 && all.count === 3 && jobs.items.length === 2
    return settled && waits !== undefined ? waits : undefined
  })
  return { definitionKey, waiting, canceled }
}

const byElement = <Row extends { readonly elementId?: string | undefined }>(rows: readonly Row[]) =>
  rows.toSorted((left, right) => (left.elementId ?? "").localeCompare(right.elementId ?? ""))

function placeOf(wait: WaitState) {
  return wait.kind === "userTask"
    ? [wait.elementId, wait.kind, wait.assignee, wait.dueAt]
    : [wait.elementId, wait.kind]
}

async function holdWaitLawsOverTheRefundAlone(
  runtime: C8Runtime,
  refund: InstanceId,
  definitionKey: string,
) {
  const names: readonly string[] = [CASE.detailUserTaskNamesItsTask, CASE.detailWaitNamesItsJob]
  const laws = ConformanceKit.runtimeLaws().filter(({ name }) => names.includes(name))
  if (laws.length !== names.length) throw new Error("the kit lacks a law of a wait's task or job")
  const version = DefinitionId(definitionKey)
  const world: SeededWorld = {
    definitionIds: {
      "order@1": version,
      "order@2": version,
      "label@1": version,
      "dispatch@1": version,
    },
    instanceIds: {
      "ORD-1001": refund,
      "ORD-1002": refund,
      "ORD-1003": refund,
      "ORD-2001": refund,
      "DSP-3001": refund,
    },
    unknown: {
      definitionId: version,
      instanceId: refund,
      incidentId: IncidentId("0"),
      bulkOperationId: BulkOperationId("0"),
    },
  }
  for (const law of laws) await law.run({ runtime, unreachableRuntime: runtime, world })
}

async function namedTasksOf(runtime: C8Runtime, instanceId: InstanceId) {
  const detail = await runtime.getInstanceDetail(instanceId)
  const waits = (detail?.waitStates ?? []).flatMap((wait) =>
    wait.kind === "userTask"
      ? [
          {
            elementId: wait.elementId,
            taskId: wait.taskId,
            createdAt: wait.createdAt,
            priority: wait.priority,
          },
        ]
      : [],
  )
  const tasks = await runtime.searchOpenTasks({ instanceId }, { limit: 10 })
  const jobs = await runtime.searchJobs({ instanceId }, { limit: 10 })
  return { waits: byElement(waits), tasks, jobs: byElement(jobs.items) }
}

export function registerJobWorkerTasks(clusterOf: ClusterOf): void {
  let seeding: Promise<Seeded> | undefined
  const seeded = () => (seeding ??= seed(clusterOf()))

  test("tasks: the cluster's jobs search lists a job-worker user task's job, its user task search never", async () => {
    const { waiting } = await seeded()
    const client = clientOf(clusterOf())

    const jobs = await client.jobs({ processInstanceKey: waiting }, { limit: 10 })
    const tasks = await client.openTasks({ processInstanceKey: waiting }, { limit: 10 })
    const listed = await runtimeOf(clusterOf()).searchJobs({ instanceId: waiting }, { limit: 10 })

    expect(
      byElement(jobs.items).map(({ elementId, type, kind, retries, state }) => ({
        elementId,
        type,
        kind,
        retries,
        state,
      })),
    ).toEqual([
      {
        elementId: APPROVE,
        type: USER_TASK_JOB,
        kind: "BPMN_ELEMENT",
        retries: 1,
        state: "CREATED",
      },
      {
        elementId: RECORD,
        type: USER_TASK_JOB,
        kind: "BPMN_ELEMENT",
        retries: 1,
        state: "CREATED",
      },
    ])
    expect(tasks.items.map(({ elementId }) => elementId)).toEqual([CHECK])
    expect(
      byElement(listed.items).map(({ elementId, retriesLeft }) => [elementId, retriesLeft]),
    ).toEqual([
      [APPROVE, 1],
      [RECORD, 1],
    ])
  })

  test("tasks: a job-worker user task counts as an open user task, and a search that cannot list it is a part", async () => {
    const { definitionKey, waiting, canceled } = await seeded()
    const runtime = runtimeOf(clusterOf())
    const at = (elementId: string): TaskFilter => ({ ...SCOPE, elementId: ElementId(elementId) })
    const filters: readonly TaskFilter[] = [
      SCOPE,
      { definitionId: DefinitionId(definitionKey) },
      { instanceId: waiting },
      { instanceId: canceled },
      at(CHECK),
      at(APPROVE),
      at(RECORD),
      { bpmnProcessId: BpmnProcessId(PROCESS), tenantId: TenantId(WORLD_TENANT.north) },
    ]

    const counts = await Promise.all(filters.map((filter) => runtime.countOpenTasks(filter)))
    const whole = await runtime.searchOpenTasks(SCOPE, { limit: 10 })

    expect(counts).toStrictEqual([3, 3, 3, 0, 1, 1, 1, 0].map((count) => ({ count })))
    expect(whole.part).toBe(true)
    expect(whole.items.map(({ elementId, instanceId }) => [elementId, instanceId])).toEqual([
      [CHECK, waiting],
    ])
    expect(await runtime.searchOpenTasks(at(APPROVE), { limit: 10 })).toStrictEqual({
      items: [],
      part: true,
    })
    const checks = await runtime.searchOpenTasks(at(CHECK), { limit: 10 })
    expect([checks.items.length, checks.part]).toEqual([1, undefined])
  })

  test("an instance waits at a job-worker user task as at a user task, with the assignee and due date of its job", async () => {
    const { waiting } = await seeded()
    const runtime = runtimeOf(clusterOf())

    const waits = (await runtime.getInstanceDetail(waiting))?.waitStates ?? []
    const model = await InstanceScreen.read(
      C8_SCREEN_ENGINE.engine,
      waiting,
      runtime,
      () => new Date(),
    )
    const rows = model === undefined ? [] : ScreenJson.instance(model).waits

    expect(byElement(waits).map(placeOf)).toEqual([
      [APPROVE, "userTask", "demo", DUE_AT],
      [CHECK, "userTask", undefined, undefined],
      [RECORD, "userTask", undefined, undefined],
    ])
    expect(
      byElement(rows).map(({ elementId, kind, assignee, dueAt }) => [
        elementId,
        kind,
        assignee,
        dueAt,
      ]),
    ).toEqual([
      [APPROVE, "userTask", "demo", DUE_AT],
      [CHECK, "userTask", undefined, undefined],
      [RECORD, "userTask", undefined, undefined],
    ])
  })

  test("detail: a user task wait names its task, a job-worker user task's its job by key and creation, which the task search cannot list", async () => {
    const { definitionKey, waiting } = await seeded()
    const runtime = runtimeOf(clusterOf())

    const { waits, tasks, jobs } = await namedTasksOf(runtime, waiting)
    const listed = tasks.items.map(({ id, elementId, createdAt, priority }) => ({
      elementId,
      taskId: id,
      createdAt,
      priority,
    }))
    const ofJobs = jobs.map(({ id, elementId, createdAt }) => ({
      elementId,
      taskId: id,
      createdAt,
    }))

    const typesOf = (rows: readonly Record<string, unknown>[]) =>
      rows.map(({ elementId, taskId, createdAt, priority }) => [
        elementId,
        typeof taskId,
        typeof createdAt,
        typeof priority,
      ])

    expect(tasks.part).toBe(true)
    expect(typesOf(listed)).toEqual([[CHECK, "string", "string", "number"]])
    expect(typesOf(ofJobs)).toEqual([
      [APPROVE, "string", "string", "undefined"],
      [RECORD, "string", "string", "undefined"],
    ])
    expect(waits).toEqual(byElement([...listed, ...ofJobs]))
    await holdWaitLawsOverTheRefundAlone(runtime, waiting, definitionKey)
  })
}
