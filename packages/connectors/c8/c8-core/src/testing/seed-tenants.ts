import { Tenants } from "../mapping/tenants.js"
import type { C8SeedEngine } from "./c8-world.js"
import { C8SeedCalls } from "./seed-calls.js"

export interface C8TenantMember {
  readonly kind: "user" | "client"
  readonly id: string
}

export interface C8Tenancy {
  readonly tenants: readonly string[]
  readonly members: readonly C8TenantMember[]
}

export interface C8TenantDeployment<Alias extends string = string> {
  readonly alias: Alias
  readonly process: string
  readonly tenantId: string
  readonly version: number
}

export interface C8TenantWorldPlan<Alias extends string> {
  readonly deployments: readonly C8TenantDeployment<Alias>[]
  readonly diagrams: Readonly<Record<string, string>>
}

export interface C8SeededTenantWorld<Alias extends string> {
  readonly definitionIds: Readonly<Record<Alias, string>>
}

interface Items {
  readonly items: readonly unknown[]
}

const MEMBER_PATHS = { user: "users", client: "clients" } as const

export class C8TenantSeed {
  private constructor(private readonly calls: C8SeedCalls) {}

  static async open(engine: C8SeedEngine, tenancy: C8Tenancy): Promise<void> {
    const seed = new C8TenantSeed(new C8SeedCalls(engine))
    for (const tenantId of tenancy.tenants) {
      await seed.calls.post("/tenants", { tenantId, name: tenantId })
    }
    for (const tenantId of [Tenants.clusterIdOf(null), ...tenancy.tenants]) {
      await seed.assign(tenantId, tenancy.members)
    }
  }

  static async seed<Alias extends string>(
    engine: C8SeedEngine,
    plan: C8TenantWorldPlan<Alias>,
  ): Promise<C8SeededTenantWorld<Alias>> {
    const seed = new C8TenantSeed(new C8SeedCalls(engine))
    const definitionIds: Partial<Record<Alias, string>> = {}
    for (const deployment of plan.deployments) {
      definitionIds[deployment.alias] = await seed.deploy(deployment, plan.diagrams)
    }
    const seeded = definitionIds as Record<Alias, string>
    await seed.untilExported(Object.values<string>(seeded))
    return { definitionIds: seeded }
  }

  private async assign(tenantId: string, members: readonly C8TenantMember[]): Promise<void> {
    for (const member of members) {
      const path = [tenantId, MEMBER_PATHS[member.kind], member.id].map(encodeURIComponent)
      await this.calls.put(`/tenants/${path.join("/")}`, {})
    }
  }

  private deploy(
    deployment: C8TenantDeployment,
    diagrams: Readonly<Record<string, string>>,
  ): Promise<string> {
    const diagram = diagrams[deployment.process]
    if (diagram === undefined) {
      throw new Error(`the tenant world has no diagram of ${deployment.process}`)
    }
    const marked = deployment.version > 1 ? `${diagram}\n<!-- ${deployment.alias} -->\n` : diagram
    return this.calls.deploy(deployment.process, marked, deployment.tenantId)
  }

  private async untilExported(keys: readonly string[]): Promise<void> {
    await this.calls.until("the tenant world in its secondary storage", async () => {
      const found = await Promise.all(
        keys.map((processDefinitionKey) =>
          this.calls.post<Items>("/process-definitions/search", {
            filter: { processDefinitionKey },
          }),
        ),
      )
      return found.every(({ items }) => items.length === 1) ? true : undefined
    })
  }
}
