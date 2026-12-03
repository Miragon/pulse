import { type CamundaClient, RestCamundaClient } from "@miragon/pulse-c8-core"
import { ElementId } from "@miragon/pulse-engine-core"
import { expect, test } from "vitest"
import { CamundaTransports } from "../../src/camunda-transports.js"
import { C8Adapter } from "../../src/index.js"
import { authorizationOf, type RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, until } from "./seed-world.js"

const ELEMENT = "Activity_NameVersion"
const JOB_TYPE = "pulse-name-version"
const PROCESSES = ["pulse-names-a", "pulse-names-b"]
const VERSIONS_OF_EACH: Readonly<Record<string, number>> = {
  "pulse-names-a": 5,
  "pulse-names-b": 4,
}
const VERSIONS = 9
const DEFINITION_BY_KEY = /\/process-definitions\/\d+$/

const modelOf = (process: string, version: number) => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="${process}-definitions" targetNamespace="https://miragon.io/pulse">
  <bpmn:process id="${process}" name="${process} ${String(version)}" isExecutable="true">
    <bpmn:startEvent id="Start"><bpmn:outgoing>ToWork</bpmn:outgoing></bpmn:startEvent>
    <bpmn:sequenceFlow id="ToWork" sourceRef="Start" targetRef="${ELEMENT}" />
    <bpmn:serviceTask id="${ELEMENT}" name="Name the version">
      <bpmn:extensionElements><zeebe:taskDefinition type="${JOB_TYPE}" /></bpmn:extensionElements>
      <bpmn:incoming>ToWork</bpmn:incoming>
    </bpmn:serviceTask>
  </bpmn:process>
</bpmn:definitions>`

type ClusterOf = () => RunningCluster

interface Deployed {
  readonly deployments: readonly {
    readonly processDefinition: { readonly processDefinitionKey: string }
  }[]
}

interface Activated {
  readonly jobs: readonly { readonly jobKey: string }[]
}

async function deployVersions(calls: ClusterCalls): Promise<string[]> {
  const keys: string[] = []
  for (const process of PROCESSES) {
    for (let version = 1; version <= (VERSIONS_OF_EACH[process] ?? 0); version += 1) {
      const form = new FormData()
      const model = new Blob([modelOf(process, version)], { type: "application/xml" })
      form.append("resources", model, `${process}.bpmn`)
      form.append("tenantId", DEFAULT_TENANT)
      const deployed = await calls.deploy<Deployed>(form)
      keys.push(deployed.deployments[0]?.processDefinition.processDefinitionKey ?? "")
    }
  }
  return keys
}

async function failWithoutRetries(cluster: RunningCluster, jobKey: string): Promise<void> {
  const answer = await fetch(`${cluster.url}/jobs/${jobKey}/failure`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authorizationOf(cluster.seed)) },
    body: JSON.stringify({ retries: 0, errorMessage: "no name" }),
  })
  if (!answer.ok) {
    throw new Error(
      `failing the job ${jobKey}: HTTP ${String(answer.status)} ${await answer.text()}`,
    )
  }
}

async function failOneJobEach(cluster: RunningCluster, definitionKeys: readonly string[]) {
  const calls = new ClusterCalls(cluster.url, cluster.seed)
  for (const processDefinitionKey of definitionKeys) {
    await calls.post("/process-instances", { processDefinitionKey, tenantId: DEFAULT_TENANT })
  }
  const jobs: string[] = []
  await until(`the ${String(VERSIONS)} jobs of the versions`, async () => {
    const { jobs: activated } = await calls.post<Activated>("/jobs/activation", {
      type: JOB_TYPE,
      worker: "pulse",
      timeout: 600_000,
      maxJobsToActivate: VERSIONS - jobs.length,
      tenantIds: [DEFAULT_TENANT],
    })
    jobs.push(...activated.map(({ jobKey }) => jobKey))
    return jobs.length >= VERSIONS ? jobs : undefined
  })
  for (const jobKey of jobs) {
    await failWithoutRetries(cluster, jobKey)
  }
}

function clientOf(cluster: RunningCluster): CamundaClient {
  const transports = new CamundaTransports(fetch, () => Date.now())
  return new RestCamundaClient(
    transports.of({ endpoint: cluster.url, credentials: cluster.reader }),
  )
}

function countingAdapter(): { readonly adapter: C8Adapter; readonly sent: string[] } {
  const sent: string[] = []
  const send: typeof fetch = (input, init) => {
    const request = new Request(input, init)
    sent.push(`${request.method} ${new URL(request.url).pathname}`)
    return fetch(input, init)
  }
  return { adapter: new C8Adapter(send), sent }
}

async function searchStatus(cluster: RunningCluster, filter: unknown) {
  const answer = await fetch(`${cluster.url}/process-definitions/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authorizationOf(cluster.reader)) },
    body: JSON.stringify({ filter }),
  })
  const { detail } = (await answer.json()) as { readonly detail?: string }
  return { status: answer.status, detail }
}

async function seed(cluster: RunningCluster): Promise<string[]> {
  const keys = await deployVersions(new ClusterCalls(cluster.url, cluster.seed))
  await failOneJobEach(cluster, keys)
  const runtime = new C8Adapter().runtime({ endpoint: cluster.url, credentials: cluster.reader })
  await until(`the ${String(VERSIONS)} incidents of the versions`, async () => {
    const { count } = await runtime.countIncidents({ elementId: ElementId(ELEMENT) })
    return count === VERSIONS ? count : undefined
  })
  return keys
}

export function registerVersionNames(clusterOf: ClusterOf): void {
  let seeding: Promise<string[]> | undefined
  const seeded = () => (seeding ??= seed(clusterOf()))

  test("names a page of incidents in nine versions by one search of their processes, as their lookups by key do", async () => {
    const cluster = clusterOf()
    const keys = await seeded()
    const { adapter, sent } = countingAdapter()
    const runtime = adapter.runtime({ endpoint: cluster.url, credentials: cluster.reader })

    const page = await runtime.searchIncidents({ elementId: ElementId(ELEMENT) }, { limit: 50 })

    expect(sent.filter((request) => request.endsWith("/process-definitions/search"))).toHaveLength(
      1,
    )
    expect(sent.filter((request) => DEFINITION_BY_KEY.test(request))).toEqual([])
    expect(page.items.map(({ definition }) => definition.id).toSorted()).toEqual(keys.toSorted())
    const byKey = new C8Adapter().runtime({ endpoint: cluster.url, credentials: cluster.reader })
    for (const incident of page.items) {
      expect((await byKey.getIncident(incident.id))?.definition).toEqual(incident.definition)
    }
  })

  test("refuses a definition search by keys, and lists processes' versions newest first, each as its lookup by key", async () => {
    const cluster = clusterOf()
    await seeded()
    const client = clientOf(cluster)
    const versions = await client.versionsAmong(PROCESSES, () => false)
    const [newest] = versions.items
    const unparsed = (field: string) => ({
      status: 400,
      detail: `Request property [filter.${field}] cannot be parsed`,
    })

    expect(versions).toMatchObject({ cut: false })
    expect(versions.items.map(({ version }) => version)).toEqual([5, 4, 4, 3, 3, 2, 2, 1, 1])
    for (const view of versions.items) {
      expect(await client.definition(view.key)).toEqual(view)
    }
    expect(await searchStatus(cluster, { processDefinitionKey: { $in: [newest?.key] } })).toEqual(
      unparsed("processDefinitionKey"),
    )
    expect(await searchStatus(cluster, { processDefinitionKey: { $eq: newest?.key } })).toEqual(
      unparsed("processDefinitionKey"),
    )
    expect(
      await searchStatus(cluster, { $or: PROCESSES.map((id) => ({ processDefinitionId: id })) }),
    ).toEqual(unparsed("$or"))
  })
}
