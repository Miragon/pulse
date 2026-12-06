import {
  C8Runtime,
  type CamundaClient,
  type JobFilter,
  RestCamundaClient,
} from "@miragon/pulse-c8-core"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  type JobSummary,
  TenantId,
} from "@miragon/pulse-engine-core"
import { WORLD_TENANT } from "@miragon/pulse-engine-core/testing"
import { expect, test } from "vitest"
import { CamundaTransports } from "../../src/camunda-transports.js"
import { C8Adapter } from "../../src/index.js"
import { authorizationOf, CAMUNDA_IMAGE, STORAGE, type RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, until } from "./seed-world.js"

const PROCESS = "pulse-job-search"
const ELEMENT = "Activity_Work"
const JOB_TYPE = "pulse-job-search"
const AN_HOUR_MS = 3_600_000
const LEASE_MS = 600_000
const SCOPE: JobFilter = { bpmnProcessId: BpmnProcessId(PROCESS), tenantId: null }
const ELASTICSEARCH_ON_8_9_MAY_CLEAR_A_FAILED_JOBS_ELEMENT =
  STORAGE !== "h2" && CAMUNDA_IMAGE.includes(":8.9.")

const MODEL = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="job-search" targetNamespace="https://miragon.io/pulse">
  <bpmn:process id="${PROCESS}" name="Job search" isExecutable="true">
    <bpmn:startEvent id="Start"><bpmn:outgoing>ToWork</bpmn:outgoing></bpmn:startEvent>
    <bpmn:sequenceFlow id="ToWork" sourceRef="Start" targetRef="${ELEMENT}" />
    <bpmn:serviceTask id="${ELEMENT}" name="Work">
      <bpmn:extensionElements><zeebe:taskDefinition type="${JOB_TYPE}" retries="3" /></bpmn:extensionElements>
      <bpmn:incoming>ToWork</bpmn:incoming>
      <bpmn:outgoing>ToEnd</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:sequenceFlow id="ToEnd" sourceRef="${ELEMENT}" targetRef="End" />
    <bpmn:endEvent id="End"><bpmn:incoming>ToEnd</bpmn:incoming></bpmn:endEvent>
  </bpmn:process>
</bpmn:definitions>`

const OUT_OF_RETRIES = { retries: 0, errorMessage: "out of retries" }

const CASES = {
  outOfRetries: "FAILED",
  retriesLeft: "FAILED",
  waiting: "CREATED",
  alsoWaiting: "CREATED",
  completed: "COMPLETED",
  canceled: "CANCELED",
  errorThrown: "ERROR_THROWN",
  belowZero: "FAILED",
} as const

type Case = keyof typeof CASES

type JobRows = Awaited<ReturnType<CamundaClient["jobs"]>>["items"]

const NAMES = Object.keys(CASES) as Case[]

interface Seeded {
  readonly definitionKey: string
  readonly instances: Readonly<Record<Case, string>>
  readonly jobs: Readonly<Record<Case, string>>
}

interface Activated {
  readonly jobs: readonly { readonly jobKey: string; readonly processInstanceKey: string }[]
}

type ClusterOf = () => RunningCluster

async function send(cluster: RunningCluster, path: string, body: unknown): Promise<void> {
  const answer = await fetch(`${cluster.url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authorizationOf(cluster.seed)) },
    body: JSON.stringify(body),
  })
  if (!answer.ok) {
    throw new Error(`POST ${path}: HTTP ${String(answer.status)} ${await answer.text()}`)
  }
}

async function deploy(calls: ClusterCalls): Promise<string> {
  const form = new FormData()
  form.append("resources", new Blob([MODEL], { type: "application/xml" }), "job-search.bpmn")
  form.append("tenantId", DEFAULT_TENANT)
  const deployed = await calls.deploy<{
    readonly deployments: readonly {
      readonly processDefinition: { readonly processDefinitionKey: string }
    }[]
  }>(form)
  return deployed.deployments[0]?.processDefinition.processDefinitionKey ?? ""
}

async function startEach(calls: ClusterCalls, definitionKey: string) {
  const instances: Partial<Record<Case, string>> = {}
  for (const name of NAMES) {
    const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
      "/process-instances",
      { processDefinitionKey: definitionKey, tenantId: DEFAULT_TENANT, variables: { name } },
    )
    instances[name] = processInstanceKey
  }
  return instances as Record<Case, string>
}

async function activateEach(calls: ClusterCalls, instances: Readonly<Record<Case, string>>) {
  const byInstance = new Map<string, string>()
  await until(`the ${String(NAMES.length)} jobs of ${PROCESS}`, async () => {
    const { jobs } = await calls.post<Activated>("/jobs/activation", {
      type: JOB_TYPE,
      worker: "pulse",
      timeout: LEASE_MS,
      maxJobsToActivate: NAMES.length - byInstance.size,
      tenantIds: [DEFAULT_TENANT],
    })
    jobs.forEach((job) => byInstance.set(job.processInstanceKey, job.jobKey))
    return byInstance.size >= NAMES.length ? byInstance : undefined
  })
  return Object.fromEntries(
    NAMES.map((name) => [name, byInstance.get(instances[name]) ?? ""]),
  ) as Record<Case, string>
}

async function settle(cluster: RunningCluster, seeded: Seeded): Promise<void> {
  const { jobs, instances } = seeded
  await send(cluster, `/jobs/${jobs.outOfRetries}/failure`, OUT_OF_RETRIES)
  await send(cluster, `/jobs/${jobs.retriesLeft}/failure`, {
    retries: 1,
    retryBackOff: AN_HOUR_MS,
    errorMessage: "try again later",
  })
  await send(cluster, `/jobs/${jobs.completed}/completion`, {})
  await send(cluster, `/jobs/${jobs.canceled}/failure`, OUT_OF_RETRIES)
  await send(cluster, `/process-instances/${instances.canceled}/cancellation`, {})
  await send(cluster, `/jobs/${jobs.errorThrown}/error`, { errorCode: "NO_STOCK" })
  await send(cluster, `/jobs/${jobs.belowZero}/failure`, { retries: -1, errorMessage: "gave up" })
}

function clientOf(cluster: RunningCluster): CamundaClient {
  const transports = new CamundaTransports(fetch, () => Date.now())
  return new RestCamundaClient(
    transports.of({ endpoint: cluster.url, credentials: cluster.reader }),
  )
}

function runtimeOf(cluster: RunningCluster): C8Runtime {
  const runtime = new C8Adapter().runtime({ endpoint: cluster.url, credentials: cluster.reader })
  if (!(runtime instanceof C8Runtime)) {
    throw new Error("the C8 adapter builds no C8Runtime")
  }
  return runtime
}

function settled(rows: JobRows, jobs: Readonly<Record<Case, string>>): boolean {
  const states = new Map(rows.map((row) => [row.key, row.state]))
  return NAMES.every((name) => states.get(jobs[name]) === CASES[name])
}

const byKey = (...keys: string[]) => keys.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))

function openOf(jobs: Readonly<Record<Case, string>>): string[] {
  return [
    jobs.belowZero,
    jobs.outOfRetries,
    jobs.retriesLeft,
    ...byKey(jobs.waiting, jobs.alsoWaiting),
  ]
}

const idsOf = (items: readonly JobSummary[]) => items.map(({ id }) => id)

async function seed(cluster: RunningCluster): Promise<Seeded> {
  const calls = new ClusterCalls(cluster.url, cluster.seed)
  const definitionKey = await deploy(calls)
  const instances = await startEach(calls, definitionKey)
  const seeded = { definitionKey, instances, jobs: await activateEach(calls, instances) }
  await settle(cluster, seeded)
  const client = clientOf(cluster)
  const open = byKey(...openOf(seeded.jobs)).join()
  await until(`the jobs of ${PROCESS} in their states, named by their version`, async () => {
    const { items } = await client.jobs({ processDefinitionId: PROCESS }, { limit: 50 })
    if (!settled(items, seeded.jobs)) {
      return undefined
    }
    const named = await runtimeOf(cluster).searchJobs(SCOPE, { limit: 50 })
    return byKey(...idsOf(named.items)).join() === open ? named : undefined
  })
  return seeded
}

export function registerJobSearch(clusterOf: ClusterOf): void {
  let seeding: Promise<Seeded> | undefined
  const seeded = () => (seeding ??= seed(clusterOf()))

  test("jobs: the cluster lists a process's open jobs, fewest retries first, then by key, and those without retries apart", async () => {
    const { jobs, instances, definitionKey } = await seeded()
    const runtime = runtimeOf(clusterOf())
    const open = openOf(jobs)
    const walked: string[] = []
    let page = await runtime.searchJobs(SCOPE, { limit: 1 })
    walked.push(...idsOf(page.items))
    while (page.next !== undefined) {
      page = await runtime.searchJobs(SCOPE, { limit: 1, after: page.next })
      walked.push(...idsOf(page.items))
    }
    const without = await runtime.searchJobs({ ...SCOPE, withoutRetries: true }, { limit: 50 })

    expect(idsOf((await runtime.searchJobs(SCOPE, { limit: 50 })).items)).toEqual(open)
    expect(walked).toEqual(open)
    expect(await runtime.countJobs(SCOPE)).toStrictEqual({ count: 5 })
    expect(idsOf(without.items)).toEqual([jobs.belowZero, jobs.outOfRetries])
    expect(without.items.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0])
    expect(without.items[1]).toMatchObject({
      instanceId: instances.outOfRetries,
      definition: { id: definitionKey, bpmnProcessId: PROCESS, tenantId: null, version: 1 },
      message: "out of retries",
    })
    expect(await runtime.countJobs({ ...SCOPE, withoutRetries: true })).toStrictEqual({ count: 2 })
    const version = { definitionId: DefinitionId(definitionKey), withoutRetries: true } as const
    expect(await runtime.countJobs(version)).toStrictEqual({ count: 2 })
    const instance = {
      instanceId: InstanceId(instances.outOfRetries),
      withoutRetries: true,
    } as const
    expect(idsOf((await runtime.searchJobs(instance, { limit: 50 })).items)).toEqual([
      jobs.outOfRetries,
    ])
  })

  test("jobs: the cluster applies an element, no element and another tenant as filters", async () => {
    const { jobs, definitionKey } = await seeded()
    const runtime = runtimeOf(clusterOf())
    const version: JobFilter = { definitionId: DefinitionId(definitionKey) }
    const { items } = await runtime.searchJobs(version, { limit: 50 })
    const named = items.filter(({ elementId }) => elementId === ELEMENT).length
    const lost = items.length - named
    const elsewhere = {
      bpmnProcessId: BpmnProcessId(PROCESS),
      tenantId: TenantId(WORLD_TENANT.north),
    }

    expect(idsOf(items)).toEqual(openOf(jobs))
    expect(
      items.filter(({ elementId }) => elementId !== undefined && elementId !== ELEMENT),
    ).toEqual([])
    expect({ lost }).toStrictEqual({
      lost: ELASTICSEARCH_ON_8_9_MAY_CLEAR_A_FAILED_JOBS_ELEMENT ? lost : 0,
    })
    expect(await runtime.countJobs({ ...version, elementId: ElementId(ELEMENT) })).toStrictEqual({
      count: named,
    })
    expect(await runtime.countJobs({ ...version, elementId: null })).toStrictEqual({ count: lost })
    expect(await runtime.countJobs({ ...version, elementId: ElementId("Start") })).toStrictEqual({
      count: 0,
    })
    expect(await runtime.countJobs(elsewhere)).toStrictEqual({ count: 0 })
  })

  test("jobs: a job failed with retries 1 and a back-off of an hour reads FAILED, failed with retries left, and has retries", async () => {
    const { jobs, instances } = await seeded()
    const cluster = clusterOf()
    const runtime = runtimeOf(cluster)

    const { items } = await clientOf(cluster).jobs(
      { processInstanceKey: instances.retriesLeft },
      { limit: 10 },
    )
    const without = await runtime.searchJobs({ ...SCOPE, withoutRetries: true }, { limit: 50 })

    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      key: jobs.retriesLeft,
      state: "FAILED",
      retries: 1,
      failedWithRetriesLeft: true,
      message: "try again later",
    })
    expect(items[0]?.endedAt).toBeUndefined()
    expect(idsOf(without.items)).toEqual([jobs.belowZero, jobs.outOfRetries])
  })
}
