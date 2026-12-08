import { Tenants } from "../mapping/tenants.js"
import { C8_WORLD, type C8SeedEngine, type C8WorldInstance } from "./c8-world.js"
import { C8SeedCalls } from "./seed-calls.js"

export interface C8RetryWorldPlan<Instance extends string> {
  readonly definitionId: string
  readonly instances: readonly C8WorldInstance<Instance>[]
}

export interface C8SeededRetryWorld<Instance extends string> {
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface ActivatedJobs {
  readonly jobs: readonly { readonly jobKey: string; readonly processInstanceKey: string }[]
}

interface Items {
  readonly items: readonly unknown[]
}

const DEFAULT_TENANT = Tenants.clusterIdOf(null)
const LEASE_MS = 60_000

export class C8RetrySeed<Instance extends string> {
  private readonly calls: C8SeedCalls

  private constructor(
    engine: C8SeedEngine,
    private readonly plan: C8RetryWorldPlan<Instance>,
  ) {
    this.calls = new C8SeedCalls(engine)
  }

  static async seed<Instance extends string>(
    engine: C8SeedEngine,
    plan: C8RetryWorldPlan<Instance>,
  ): Promise<C8SeededRetryWorld<Instance>> {
    const seed = new C8RetrySeed(engine, plan)
    const instanceIds = await seed.startEach()
    const started = Object.values<string>(instanceIds)
    const jobs = [...(await seed.activated(started)).values()]
    await seed.calls.untilExportedWithElement(`the jobs of ${C8_WORLD.retriedJobType}`, jobs)
    for (const jobKey of jobs) {
      await seed.calls.post(`/jobs/${jobKey}/failure`, {
        retries: 0,
        errorMessage: C8_WORLD.workerError,
      })
    }
    await seed.untilOpen(started)
    return { instanceIds }
  }

  private async startEach(): Promise<Record<Instance, string>> {
    const instanceIds: Partial<Record<Instance, string>> = {}
    for (const instance of this.plan.instances) {
      const started = await this.calls.post<{ readonly processInstanceKey: string }>(
        "/process-instances",
        {
          processDefinitionKey: this.plan.definitionId,
          tenantId: DEFAULT_TENANT,
          businessId: instance.businessKey,
          variables: C8SeedCalls.plainVariables(instance.variables),
        },
      )
      instanceIds[instance.businessKey] = started.processInstanceKey
    }
    return instanceIds as Record<Instance, string>
  }

  private async activated(instanceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const byInstance = new Map<string, string>()
    return this.calls.until(`the jobs of ${C8_WORLD.retriedJobType}`, async () => {
      const { jobs } = await this.calls.post<ActivatedJobs>("/jobs/activation", {
        type: C8_WORLD.retriedJobType,
        worker: "pulse-seed",
        timeout: LEASE_MS,
        maxJobsToActivate: instanceIds.length,
        tenantIds: [DEFAULT_TENANT],
      })
      jobs
        .filter((job) => instanceIds.includes(job.processInstanceKey))
        .forEach((job) => byInstance.set(job.processInstanceKey, job.jobKey))
      return byInstance.size === instanceIds.length ? byInstance : undefined
    })
  }

  private async untilOpen(instanceIds: readonly string[]): Promise<void> {
    await this.calls.until("an open incident of each retried instance", async () => {
      const open = await this.calls.post<Items>("/incidents/search", {
        filter: { processInstanceKey: { $in: instanceIds }, state: "ACTIVE" },
      })
      return open.items.length === instanceIds.length ? true : undefined
    })
  }
}
