import { C8Runtime } from "@miragon/pulse-c8-core"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  type OpenTask,
  type TaskFilter,
  TenantId,
} from "@miragon/pulse-engine-core"
import { WORLD_TENANT } from "@miragon/pulse-engine-core/testing"
import { expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import { authorizationOf, type RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, until } from "./seed-world.js"

const PROCESS = "pulse-task-search"
const REVIEW = "Activity_TaskSearchReview"
const APPROVE = "Activity_TaskSearchApprove"
const SCOPE: TaskFilter = { bpmnProcessId: BpmnProcessId(PROCESS), tenantId: null }

const modelOf = (name: string) => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="task-search" targetNamespace="https://miragon.io/pulse">
  <bpmn:process id="${PROCESS}" name="${name}" isExecutable="true">
    <bpmn:startEvent id="Start"><bpmn:outgoing>ToReview</bpmn:outgoing></bpmn:startEvent>
    <bpmn:sequenceFlow id="ToReview" sourceRef="Start" targetRef="${REVIEW}" />
    <bpmn:userTask id="${REVIEW}" name="Review">
      <bpmn:extensionElements><zeebe:userTask /></bpmn:extensionElements>
      <bpmn:incoming>ToReview</bpmn:incoming>
      <bpmn:outgoing>ToApprove</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="ToApprove" sourceRef="${REVIEW}" targetRef="${APPROVE}" />
    <bpmn:userTask id="${APPROVE}" name="Approve">
      <bpmn:extensionElements><zeebe:userTask /></bpmn:extensionElements>
      <bpmn:incoming>ToApprove</bpmn:incoming>
      <bpmn:outgoing>ToEnd</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="ToEnd" sourceRef="${APPROVE}" targetRef="End" />
    <bpmn:endEvent id="End"><bpmn:incoming>ToEnd</bpmn:incoming></bpmn:endEvent>
  </bpmn:process>
</bpmn:definitions>`

const STARTS = ["first", "second", "approving", "canceled", "newer"] as const

type Start = (typeof STARTS)[number]

interface Seeded {
  readonly versions: readonly [string, string]
  readonly instances: Readonly<Record<Start, string>>
  readonly open: readonly string[]
}

type ClusterOf = () => RunningCluster

async function send(cluster: RunningCluster, path: string): Promise<void> {
  const answer = await fetch(`${cluster.url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authorizationOf(cluster.seed)) },
    body: "{}",
  })
  if (!answer.ok) {
    throw new Error(`POST ${path}: HTTP ${String(answer.status)} ${await answer.text()}`)
  }
}

async function deploy(calls: ClusterCalls, name: string): Promise<string> {
  const form = new FormData()
  form.append("resources", new Blob([modelOf(name)], { type: "application/xml" }), "tasks.bpmn")
  form.append("tenantId", DEFAULT_TENANT)
  const deployed = await calls.deploy<{
    readonly deployments: readonly {
      readonly processDefinition: { readonly processDefinitionKey: string }
    }[]
  }>(form)
  return deployed.deployments[0]?.processDefinition.processDefinitionKey ?? ""
}

function runtimeOf(cluster: RunningCluster): C8Runtime {
  const runtime = new C8Adapter().runtime({ endpoint: cluster.url, credentials: cluster.reader })
  if (!(runtime instanceof C8Runtime)) {
    throw new Error("the C8 adapter builds no C8Runtime")
  }
  return runtime
}

async function openAt(runtime: C8Runtime, instanceId: string, elementId: string) {
  const filter = { instanceId: InstanceId(instanceId), elementId: ElementId(elementId) }
  const { items } = await runtime.searchOpenTasks(filter, { limit: 10 })
  return items.length === 1 ? items[0] : undefined
}

async function startEach(calls: ClusterCalls, versions: readonly [string, string]) {
  const instances: Partial<Record<Start, string>> = {}
  for (const name of STARTS) {
    const definition = name === "newer" ? versions[1] : versions[0]
    const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
      "/process-instances",
      { processDefinitionKey: definition, tenantId: DEFAULT_TENANT, variables: { name } },
    )
    instances[name] = processInstanceKey
  }
  return instances as Record<Start, string>
}

async function seed(cluster: RunningCluster): Promise<Seeded> {
  const calls = new ClusterCalls(cluster.url, cluster.seed)
  const versions = [
    await deploy(calls, "Task search"),
    await deploy(calls, "Task search 2"),
  ] as const
  const instances = await startEach(calls, versions)
  const runtime = runtimeOf(cluster)
  const reviews = await until(`the review of each instance of ${PROCESS}`, async () => {
    const found = await Promise.all(STARTS.map((name) => openAt(runtime, instances[name], REVIEW)))
    return found.every((task) => task !== undefined) ? found : undefined
  })
  await send(cluster, `/user-tasks/${reviews[STARTS.indexOf("approving")]?.id ?? ""}/completion`)
  await send(cluster, `/process-instances/${instances.canceled}/cancellation`)
  const approve = await until("the approval after the review it completed", async () => {
    const [left, all, task] = await Promise.all([
      runtime.countOpenTasks({ instanceId: InstanceId(instances.canceled) }),
      runtime.countOpenTasks(SCOPE),
      openAt(runtime, instances.approving, APPROVE),
    ])
    return left.count === 0 && all.count === STARTS.length - 1 ? task : undefined
  })
  const reviewOf = (name: Start) => reviews[STARTS.indexOf(name)]?.id ?? ""
  return {
    versions,
    instances,
    open: [reviewOf("first"), reviewOf("second"), reviewOf("newer"), approve.id],
  }
}

async function walk(runtime: C8Runtime, filter: TaskFilter): Promise<OpenTask[]> {
  const walked: OpenTask[] = []
  let page = await runtime.searchOpenTasks(filter, { limit: 1 })
  walked.push(...page.items)
  while (page.next !== undefined) {
    page = await runtime.searchOpenTasks(filter, { limit: 1, after: page.next })
    walked.push(...page.items)
  }
  return walked
}

const idsOf = (items: readonly OpenTask[]) => items.map(({ id }) => id)

export function registerTaskSearch(clusterOf: ClusterOf): void {
  let seeding: Promise<Seeded> | undefined
  const seeded = () => (seeding ??= seed(clusterOf()))

  test("tasks: the cluster lists a process's open user tasks oldest first, a completed and a canceled one left out", async () => {
    const { open } = await seeded()
    const runtime = runtimeOf(clusterOf())

    const listed = (await runtime.searchOpenTasks(SCOPE, { limit: 50 })).items
    const walked = await walk(runtime, SCOPE)
    const created = listed.map(({ createdAt }) => Date.parse(createdAt))

    expect([...idsOf(listed)].sort()).toEqual([...open].sort())
    expect(idsOf(listed).at(-1)).toBe(open.at(-1))
    expect(created).toEqual([...created].sort((left, right) => left - right))
    expect(idsOf(walked)).toEqual(idsOf(listed))
    expect(await runtime.countOpenTasks(SCOPE)).toStrictEqual({ count: 4 })
  })

  test("tasks: the cluster applies a version, an element, an instance and another tenant as filters", async () => {
    const { open, versions, instances } = await seeded()
    const runtime = runtimeOf(clusterOf())
    const newer: TaskFilter = { definitionId: DefinitionId(versions[1]) }
    const at = (elementId: string): TaskFilter => ({ ...SCOPE, elementId: ElementId(elementId) })
    const ofInstance = (name: Start): TaskFilter => ({ instanceId: InstanceId(instances[name]) })
    const filters: readonly TaskFilter[] = [
      { definitionId: DefinitionId(versions[0]) },
      newer,
      at(REVIEW),
      at(APPROVE),
      { elementId: ElementId(APPROVE) },
      ofInstance("approving"),
      ofInstance("canceled"),
      { bpmnProcessId: BpmnProcessId(PROCESS), tenantId: TenantId(WORLD_TENANT.north) },
    ]
    const counts = await Promise.all(
      filters.map(async (filter) => (await runtime.countOpenTasks(filter)).count),
    )

    expect(counts).toEqual([3, 1, 3, 1, 1, 1, 0, 0])
    const reviews = await runtime.searchOpenTasks(at(REVIEW), { limit: 50 })
    expect([...idsOf(reviews.items)].sort()).toEqual(open.slice(0, 3).sort())
    const newest = await runtime.searchOpenTasks(newer, { limit: 50 })
    expect(idsOf(newest.items)).toEqual([open[2]])
  })

  test("tasks: a row names its instance, version, element, name, priority and creation", async () => {
    const { open, versions, instances } = await seeded()
    const runtime = runtimeOf(clusterOf())

    const { items } = await runtime.searchOpenTasks(
      { instanceId: InstanceId(instances.approving) },
      { limit: 10 },
    )

    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      id: open[3],
      instanceId: instances.approving,
      definition: {
        id: versions[0],
        bpmnProcessId: PROCESS,
        tenantId: null,
        version: 1,
        name: "Task search",
      },
      elementId: APPROVE,
      elementName: "Approve",
      priority: 50,
    })
    expect(Number.isNaN(Date.parse(items[0]?.createdAt ?? ""))).toBe(false)
  })
}
