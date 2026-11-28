import { WORLD_TENANT, WORLD_TENANT_DEPLOYMENTS } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import type { C8SeedAnswer, C8SeedEngine, C8SeedRequest } from "../../src/testing/c8-world.js"
import { C8TenantSeed } from "../../src/testing/seed-tenants.js"

const ROOT = "http://cluster.test/v2"
const DIAGRAMS = { label: "<label/>", dispatch: "<dispatch/>" }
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
  private clock = 0

  constructor(private exportedAfter = 0) {}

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
    return Promise.resolve(answer(line === "POST /tenants" ? 201 : 204))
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
    })
    const deployed = cluster.sent.filter(({ line }) => line === "POST /deployments")
    expect(deployed.map(({ body }) => /name="tenantId"\r\n\r\n(\S+)/.exec(body)?.[1])).toEqual([
      "pulse-north",
      "pulse-south",
      "pulse-south",
      "pulse-north",
    ])
    expect(deployed[1]?.body).toContain("\r\n<label/>\r\n")
    expect(deployed[2]?.body).toContain("\r\n<label/>\n<!-- south/label@2 -->\n\r\n")
  })

  test("waits until the secondary storage shows every deployed version by its key", async () => {
    const cluster = new TenantCluster(5)

    await C8TenantSeed.seed(cluster, PLAN)

    const searches = cluster.sent.filter(({ line }) => line === DEFINITIONS)
    expect(searches).toHaveLength(12)
    expect(JSON.parse(searches[0]?.body ?? "") as unknown).toStrictEqual({
      filter: { processDefinitionKey: "key-pulse-north/label@1" },
    })
    expect(cluster.waits).toStrictEqual([250, 250])
  })

  test("fails on a diagram the plan lacks", async () => {
    await expect(
      C8TenantSeed.seed(new TenantCluster(), { ...PLAN, diagrams: { label: "<label/>" } }),
    ).rejects.toThrow("the tenant world has no diagram of dispatch")
  })
})
