import { Tenants } from "../mapping/tenants.js"
import { C8_WORLD, type C8SeedEngine, type C8WorldInstance } from "./c8-world.js"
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

export interface C8TenantWorldPlan<
  Alias extends string,
  Instance extends string = never,
  Waiting extends string = never,
> {
  readonly deployments: readonly C8TenantDeployment<Alias>[]
  readonly diagrams: Readonly<Record<string, string>>
  readonly instances?: readonly C8WorldInstance<Instance, NoInfer<Alias>>[]
  readonly waiting?: readonly C8WorldInstance<Waiting, NoInfer<Alias>>[]
}

export interface C8SeededTenantWorld<Alias extends string, Instance extends string = never> {
  readonly definitionIds: Readonly<Record<Alias, string>>
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface Items {
  readonly items: readonly unknown[]
}

interface ActivatedJobs {
  readonly jobs: readonly { readonly jobKey: string }[]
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

  static async seed<
    Alias extends string,
    Instance extends string = never,
    Waiting extends string = never,
  >(
    engine: C8SeedEngine,
    plan: C8TenantWorldPlan<Alias, Instance, Waiting>,
  ): Promise<C8SeededTenantWorld<Alias, Instance | Waiting>> {
    const seed = new C8TenantSeed(new C8SeedCalls(engine))
    const definitionIds: Partial<Record<Alias, string>> = {}
    for (const deployment of plan.deployments) {
      definitionIds[deployment.alias] = await seed.deploy(deployment, plan.diagrams)
    }
    const seeded = definitionIds as Record<Alias, string>
    await seed.untilExported(Object.values<string>(seeded))
    const failing = await seed.startAll(plan.instances ?? [], seeded, plan.deployments)
    const started = Object.values<string>(failing)
    if (started.length > 0) {
      const tenants = [...new Set(plan.deployments.map(({ tenantId }) => tenantId))]
      await seed.failJobs(started.length, tenants)
      await seed.untilFailed(started)
    }
    const waiting = await seed.startAll(plan.waiting ?? [], seeded, plan.deployments)
    await seed.untilWaiting(Object.values<string>(waiting))
    return { definitionIds: seeded, instanceIds: { ...failing, ...waiting } }
  }

  private async startAll<Alias extends string, Instance extends string>(
    instances: readonly C8WorldInstance<Instance, Alias>[],
    definitionIds: Readonly<Record<Alias, string>>,
    deployments: readonly C8TenantDeployment<Alias>[],
  ): Promise<Record<Instance, string>> {
    const instanceIds: Partial<Record<Instance, string>> = {}
    for (const instance of instances) {
      const deployment = deployments.find(({ alias }) => alias === instance.deployment)
      instanceIds[instance.businessKey] = await this.start(instance, definitionIds, deployment)
    }
    return instanceIds as Record<Instance, string>
  }

  private async start<Alias extends string>(
    instance: C8WorldInstance<string, Alias>,
    definitionIds: Readonly<Record<Alias, string>>,
    deployment: C8TenantDeployment<Alias> | undefined,
  ): Promise<string> {
    if (deployment === undefined) {
      throw new Error(`the tenant world has no deployment ${instance.deployment}`)
    }
    const started = await this.calls.post<{ readonly processInstanceKey: string }>(
      "/process-instances",
      {
        processDefinitionKey: definitionIds[instance.deployment],
        tenantId: deployment.tenantId,
        businessId: instance.businessKey,
        variables: instance.variables,
      },
    )
    return started.processInstanceKey
  }

  private async failJobs(count: number, tenantIds: readonly string[]): Promise<void> {
    let failed = 0
    await this.calls.until(`${String(count)} failing jobs in the tenants`, async () => {
      for (const type of C8_WORLD.failingJobTypes) {
        const answer = await this.calls.post<ActivatedJobs>("/jobs/activation", {
          type,
          worker: "pulse-seed",
          timeout: 60_000,
          maxJobsToActivate: count,
          tenantIds,
        })
        for (const { jobKey } of answer.jobs) {
          await this.calls.post(`/jobs/${jobKey}/failure`, {
            retries: 0,
            errorMessage: C8_WORLD.workerError,
          })
          failed += 1
        }
      }
      return failed >= count ? true : undefined
    })
  }

  private async untilFailed(instanceKeys: readonly string[]): Promise<void> {
    const processInstanceKey = { $in: instanceKeys }
    await this.calls.until("the tenant world's incidents in its secondary storage", async () => {
      const [incidents, instances] = await Promise.all([
        this.calls.post<Items>("/incidents/search", {
          filter: { processInstanceKey, state: "ACTIVE" },
        }),
        this.calls.post<Items>("/process-instances/search", {
          filter: { processInstanceKey, hasIncident: true },
        }),
      ])
      const exported = [incidents, instances].every(
        ({ items }) => items.length === instanceKeys.length,
      )
      return exported ? true : undefined
    })
  }

  private async untilWaiting(instanceKeys: readonly string[]): Promise<void> {
    for (const processInstanceKey of instanceKeys) {
      await this.calls.until(
        `the user task of ${processInstanceKey} in its secondary storage`,
        async () => {
          const [tasks, instances] = await Promise.all([
            this.calls.post<Items>("/user-tasks/search", { filter: { processInstanceKey } }),
            this.calls.post<Items>("/process-instances/search", { filter: { processInstanceKey } }),
          ])
          return tasks.items.length > 0 && instances.items.length > 0 ? true : undefined
        },
      )
    }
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
