import { Tenants } from "../mapping/tenants.js"
import { C8_WORLD, type C8SeedEngine } from "./c8-world.js"
import { C8SeedCalls } from "./seed-calls.js"

export type C8JobOutcome = "retriesLeft" | "completed" | "canceled"

export interface C8JobWorldPlan<Instance extends string> {
  readonly process: string
  readonly diagram: string
  readonly instances: readonly {
    readonly businessKey: Instance
    readonly outcome: C8JobOutcome
  }[]
  readonly retriesLeft: number
}

export interface C8SeededJobWorld<Instance extends string> {
  readonly definitionId: string
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface ActivatedJobs {
  readonly jobs: readonly { readonly jobKey: string; readonly processInstanceKey: string }[]
}

interface Items<Item> {
  readonly items: readonly Item[]
}

interface JobRow {
  readonly state: string
  readonly retries: number
}

const DEFAULT_TENANT = Tenants.clusterIdOf(null)
const RETRY_BACK_OFF_MS = 3_600_000
const LEASE_MS = 600_000
const SETTLED: Readonly<Record<C8JobOutcome, string>> = {
  retriesLeft: "FAILED",
  completed: "COMPLETED",
  canceled: "CANCELED",
}

export class C8JobSeed<Instance extends string> {
  private readonly calls: C8SeedCalls

  private constructor(
    engine: C8SeedEngine,
    private readonly plan: C8JobWorldPlan<Instance>,
  ) {
    this.calls = new C8SeedCalls(engine)
  }

  static async seed<Instance extends string>(
    engine: C8SeedEngine,
    plan: C8JobWorldPlan<Instance>,
  ): Promise<C8SeededJobWorld<Instance>> {
    const seed = new C8JobSeed(engine, plan)
    const definitionId = await seed.calls.deploy(plan.process, plan.diagram, DEFAULT_TENANT)
    const instanceIds = await seed.startEach(definitionId)
    const jobs = await seed.activated(Object.values<string>(instanceIds))
    await seed.calls.untilExportedWithElement(`the jobs of ${plan.process}`, [...jobs.values()])
    for (const { businessKey, outcome } of plan.instances) {
      const instanceId = instanceIds[businessKey]
      await seed.settle(outcome, instanceId, jobs.get(instanceId) ?? "")
    }
    await seed.untilExported(instanceIds)
    return { definitionId, instanceIds }
  }

  private async startEach(definitionId: string): Promise<Record<Instance, string>> {
    const instanceIds: Partial<Record<Instance, string>> = {}
    for (const { businessKey, outcome } of this.plan.instances) {
      const started = await this.calls.post<{ readonly processInstanceKey: string }>(
        "/process-instances",
        {
          processDefinitionKey: definitionId,
          tenantId: DEFAULT_TENANT,
          businessId: businessKey,
          variables: { outcome },
        },
      )
      instanceIds[businessKey] = started.processInstanceKey
    }
    return instanceIds as Record<Instance, string>
  }

  private async activated(instanceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const byInstance = new Map<string, string>()
    return this.calls.until(`the jobs of ${this.plan.process}`, async () => {
      const { jobs } = await this.calls.post<ActivatedJobs>("/jobs/activation", {
        type: C8_WORLD.invoiceJobType,
        worker: "pulse-seed",
        timeout: LEASE_MS,
        maxJobsToActivate: instanceIds.length,
        tenantIds: [DEFAULT_TENANT],
      })
      jobs.forEach((job) => byInstance.set(job.processInstanceKey, job.jobKey))
      return instanceIds.every((id) => byInstance.has(id)) ? byInstance : undefined
    })
  }

  private async settle(outcome: C8JobOutcome, instanceId: string, jobKey: string): Promise<void> {
    if (outcome === "completed") {
      await this.calls.post(`/jobs/${jobKey}/completion`, {})
      return
    }
    const errorMessage = C8_WORLD.workerError
    if (outcome === "retriesLeft") {
      const retries = this.plan.retriesLeft
      await this.calls.post(`/jobs/${jobKey}/failure`, {
        retries,
        retryBackOff: RETRY_BACK_OFF_MS,
        errorMessage,
      })
      return
    }
    await this.calls.post(`/jobs/${jobKey}/failure`, { retries: 0, errorMessage })
    await this.calls.post(`/process-instances/${instanceId}/cancellation`, {})
  }

  private async untilExported(instanceIds: Readonly<Record<Instance, string>>): Promise<void> {
    await this.calls.until("the job world in its secondary storage", async () => {
      const settled = await Promise.all(
        this.plan.instances.map(({ businessKey, outcome }) =>
          this.settledAs(instanceIds[businessKey], outcome),
        ),
      )
      const versions = await this.calls.post<Items<unknown>>("/process-definitions/search", {
        filter: { processDefinitionId: this.plan.process },
      })
      return settled.every(Boolean) && versions.items.length === 1 ? true : undefined
    })
  }

  private async settledAs(instanceId: string, outcome: C8JobOutcome): Promise<boolean> {
    const rows = await this.calls.post<Items<JobRow>>("/jobs/search", {
      filter: { processInstanceKey: instanceId },
    })
    const retries = outcome === "retriesLeft" ? this.plan.retriesLeft : undefined
    return rows.items.some(
      (row) => row.state === SETTLED[outcome] && (retries === undefined || row.retries === retries),
    )
  }
}
