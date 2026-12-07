import {
  WORLD_TENANT,
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  WORLD_TENANT_WAITING,
} from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import type { C8SeedAnswer, C8SeedEngine, C8SeedRequest } from "../../src/testing/c8-world.js"
import { C8TenantSeed } from "../../src/testing/seed-tenants.js"

const ROOT = "http://cluster.test/v2"
const DIAGRAMS = { label: "<label/>", dispatch: "<dispatch/>", claim: "<claim/>" }
const PLAN = {
  deployments: WORLD_TENANT_DEPLOYMENTS.map(({ alias, process, tenant, version }) => ({
    alias,
    process,
    tenantId: WORLD_TENANT[tenant],
    version,
  })),
  diagrams: DIAGRAMS,
}
const TENANCY = {
  tenants: [WORLD_TENANT.north, WORLD_TENANT.south],
  members: [
    { kind: "user", id: "reader" },
    { kind: "client", id: "pulse reader" },
  ],
} as const
const DEFINITIONS = "POST /process-definitions/search"

type Keys = string | { readonly $in: readonly string[] }

function answer(status: number, body?: unknown): C8SeedAnswer {
  const text = body === undefined ? "" : JSON.stringify(body)
  return { ok: status < 300, status, text: () => Promise.resolve(text) }
}

function markerOf(body: string): string | undefined {
  const start = body.lastIndexOf("<!-- ")
  const end = start < 0 ? -1 : body.indexOf(" -->", start)
  return end < 0 ? undefined : body.slice(start + "<!-- ".length, end)
}

class TenantCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []
  readonly waits: number[] = []
  private readonly jobsOnce = ["job-1", "job-2", "job-3"]
  private clock = 0

  constructor(
    private exportedAfter = 0,
    private tasksAfter = 0,
  ) {}

  private static keysOf(keys: Keys): readonly string[] {
    return typeof keys === "string" ? [keys] : keys.$in
  }

  get lines(): string[] {
    return this.sent.map(({ line }) => line)
  }

  send(url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    const line = `${request.method} ${url.slice(ROOT.length)}`
    this.sent.push({ line, body: request.body })
    if (line === "POST /deployments") {
      const marker = markerOf(request.body)
      const tenant = /name="tenantId"\r\n\r\n(\S+)/.exec(request.body)?.[1]
      const process = /filename="(\w+)\.bpmn"/.exec(request.body)?.[1]
      const key = `key-${String(tenant)}/${marker ?? `${String(process)}@1`}`
      return Promise.resolve(
        answer(200, { deployments: [{ processDefinition: { processDefinitionKey: key } }] }),
      )
    }
    if (line === DEFINITIONS) {
      const exported = this.exportedAfter-- <= 0
      return Promise.resolve(answer(200, { items: exported ? [{}] : [] }))
    }
    return Promise.resolve(this.runs(line, request.body))
  }

  private runs(line: string, body: string): C8SeedAnswer {
    if (line === "POST /process-instances") {
      const { businessId } = JSON.parse(body) as { businessId: string }
      return answer(200, { processInstanceKey: `run-${businessId}` })
    }
    if (line === "POST /jobs/activation") {
      const { type } = JSON.parse(body) as { type: string }
      const jobs = type === "render-label" ? this.jobsOnce.splice(0, 2) : []
      return answer(200, { jobs: jobs.map((jobKey) => ({ jobKey })) })
    }
    if (line === "POST /incidents/search" || line === "POST /process-instances/search") {
      const { filter } = JSON.parse(body) as { filter: { processInstanceKey: Keys } }
      return answer(200, { items: TenantCluster.keysOf(filter.processInstanceKey) })
    }
    if (line === "POST /user-tasks/search") {
      return answer(200, { items: this.tasksAfter-- <= 0 ? [{}] : [] })
    }
    return answer(line === "POST /tenants" ? 201 : 204)
  }

  wait(ms: number): Promise<void> {
    this.waits.push(ms)
    this.clock += ms
    return Promise.resolve()
  }

  now(): number {
    return this.clock
  }
}

class RefusingCluster extends TenantCluster {
  override send(): Promise<C8SeedAnswer> {
    return Promise.resolve(answer(409, { title: "ALREADY_EXISTS" }))
  }
}

describe("C8TenantSeed.open", () => {
  test("creates each tenant, then assigns each member to the default tenant and to each tenant", async () => {
    const cluster = new TenantCluster()

    await C8TenantSeed.open(cluster, TENANCY)

    expect(cluster.lines).toStrictEqual([
      "POST /tenants",
      "POST /tenants",
      "PUT /tenants/%3Cdefault%3E/users/reader",
      "PUT /tenants/%3Cdefault%3E/clients/pulse%20reader",
      "PUT /tenants/pulse-north/users/reader",
      "PUT /tenants/pulse-north/clients/pulse%20reader",
      "PUT /tenants/pulse-south/users/reader",
      "PUT /tenants/pulse-south/clients/pulse%20reader",
    ])
    expect(cluster.sent.slice(0, 2).map(({ body }) => JSON.parse(body) as unknown)).toStrictEqual([
      { tenantId: "pulse-north", name: "pulse-north" },
      { tenantId: "pulse-south", name: "pulse-south" },
    ])
  })

  test("fails on a tenant the cluster refuses, naming the request and the answer", async () => {
    const refusing = new RefusingCluster()

    await expect(C8TenantSeed.open(refusing, TENANCY)).rejects.toThrow(
      'POST /tenants: HTTP 409 {"title":"ALREADY_EXISTS"}',
    )
  })
})

describe("C8TenantSeed.seed", () => {
  test("deploys each diagram into its tenant in the plan's order, a second version marked by its alias", async () => {
    const cluster = new TenantCluster()

    const world = await C8TenantSeed.seed(cluster, PLAN)

    expect(world.definitionIds).toStrictEqual({
      "north/label@1": "key-pulse-north/label@1",
      "south/label@1": "key-pulse-south/label@1",
      "south/label@2": "key-pulse-south/south/label@2",
      "north/dispatch@1": "key-pulse-north/dispatch@1",
      "north/claim@1": "key-pulse-north/claim@1",
    })
    const deployed = cluster.sent.filter(({ line }) => line === "POST /deployments")
    expect(deployed.map(({ body }) => /name="tenantId"\r\n\r\n(\S+)/.exec(body)?.[1])).toEqual([
      "pulse-north",
      "pulse-south",
      "pulse-south",
      "pulse-north",
      "pulse-north",
    ])
    expect(deployed[1]?.body).toContain("\r\n<label/>\r\n")
    expect(deployed[2]?.body).toContain("\r\n<label/>\n<!-- south/label@2 -->\n\r\n")
  })

  test("waits until the secondary storage shows every deployed version by its key", async () => {
    const cluster = new TenantCluster(6)

    await C8TenantSeed.seed(cluster, PLAN)

    const searches = cluster.sent.filter(({ line }) => line === DEFINITIONS)
    expect(searches).toHaveLength(15)
    expect(JSON.parse(searches[0]?.body ?? "") as unknown).toStrictEqual({
      filter: { processDefinitionKey: "key-pulse-north/label@1" },
    })
    expect(cluster.waits).toStrictEqual([250, 250])
  })

  test("starts each instance in its version's tenant, fails its job, and waits for its incident", async () => {
    const cluster = new TenantCluster()

    const world = await C8TenantSeed.seed(cluster, { ...PLAN, instances: WORLD_TENANT_INSTANCES })

    expect(world.instanceIds).toStrictEqual({
      "LBL-N-1": "run-LBL-N-1",
      "LBL-S-1": "run-LBL-S-1",
      "LBL-S-2": "run-LBL-S-2",
    })
    const started = cluster.sent.filter(({ line }) => line === "POST /process-instances")
    expect(started.map(({ body }) => JSON.parse(body) as unknown)).toStrictEqual([
      {
        processDefinitionKey: "key-pulse-north/label@1",
        tenantId: "pulse-north",
        businessId: "LBL-N-1",
        variables: { orderId: "ORD-4001" },
      },
      {
        processDefinitionKey: "key-pulse-south/label@1",
        tenantId: "pulse-south",
        businessId: "LBL-S-1",
        variables: { orderId: "ORD-4002" },
      },
      {
        processDefinitionKey: "key-pulse-south/south/label@2",
        tenantId: "pulse-south",
        businessId: "LBL-S-2",
        variables: { orderId: "ORD-4003" },
      },
    ])
    expect(cluster.lines.filter((line) => line.endsWith("/failure"))).toStrictEqual([
      "POST /jobs/job-1/failure",
      "POST /jobs/job-2/failure",
      "POST /jobs/job-3/failure",
    ])
    const activation = cluster.sent.find(({ line }) => line === "POST /jobs/activation")
    expect(JSON.parse(activation?.body ?? "") as unknown).toMatchObject({
      tenantIds: ["pulse-north", "pulse-south"],
    })
    expect(cluster.lines.slice(-2)).toStrictEqual([
      "POST /incidents/search",
      "POST /process-instances/search",
    ])
  })

  test("starts the instances that wait at a user task after the failing ones, and waits until the secondary storage shows each and its task", async () => {
    const cluster = new TenantCluster(0, 2)
    const plan = { ...PLAN, instances: WORLD_TENANT_INSTANCES, waiting: WORLD_TENANT_WAITING }

    const world = await C8TenantSeed.seed(cluster, plan)

    expect(world.instanceIds).toMatchObject({ "LBL-N-1": "run-LBL-N-1", "CLM-N-1": "run-CLM-N-1" })
    const started = cluster.sent.filter(({ line }) => line === "POST /process-instances")
    expect(JSON.parse(started.at(-1)?.body ?? "") as unknown).toStrictEqual({
      processDefinitionKey: "key-pulse-north/claim@1",
      tenantId: "pulse-north",
      businessId: "CLM-N-1",
      variables: { orderId: "ORD-4004" },
    })
    expect(cluster.lines.filter((line) => line.endsWith("/failure"))).toHaveLength(3)
    const lastStart = cluster.sent.findLastIndex(({ line }) => line === "POST /process-instances")
    const reads = cluster.sent.slice(lastStart + 1)
    expect(reads.map(({ line, body }) => `${line} ${body}`)).toStrictEqual(
      Array.from({ length: 3 }, () => [
        'POST /user-tasks/search {"filter":{"processInstanceKey":"run-CLM-N-1"}}',
        'POST /process-instances/search {"filter":{"processInstanceKey":"run-CLM-N-1"}}',
      ]).flat(),
    )
  })

  test("starts none and fails no job where the plan names no instance", async () => {
    const cluster = new TenantCluster()

    const world = await C8TenantSeed.seed(cluster, PLAN)

    expect(world.instanceIds).toStrictEqual({})
    expect(cluster.lines.filter((line) => line.startsWith("POST /jobs"))).toStrictEqual([])
  })

  test("fails on an instance of a deployment the plan lacks, before it starts one", async () => {
    const cluster = new TenantCluster()
    const stray = { businessKey: "LBL-X", deployment: "west/label@1", variables: {} }
    const instances = [stray as unknown as (typeof WORLD_TENANT_INSTANCES)[number]]

    await expect(C8TenantSeed.seed(cluster, { ...PLAN, instances })).rejects.toThrow(
      "the tenant world has no deployment west/label@1",
    )
    expect(cluster.lines).not.toContain("POST /process-instances")
  })

  test("fails on a diagram the plan lacks", async () => {
    await expect(
      C8TenantSeed.seed(new TenantCluster(), { ...PLAN, diagrams: { label: "<label/>" } }),
    ).rejects.toThrow("the tenant world has no diagram of dispatch")
  })
})
