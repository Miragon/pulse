import type { C8SeedEngine, C8WorldInstance } from "./c8-world.js"
import { C8SeedCalls } from "./seed-calls.js"
import { C8RetrySeed } from "./seed-retries.js"

export interface C8CancelWorldPlan<Instance extends string, Deployment extends string> {
  readonly definitionIds: Readonly<Record<Deployment, string>>
  readonly instances: readonly C8WorldInstance<Instance, Deployment>[]
}

export interface C8SeededCancelWorld<Instance extends string> {
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface Instances {
  readonly items: readonly {
    readonly processInstanceKey: string
    readonly state: string
    readonly parentProcessInstanceKey?: string | null
  }[]
}

const FAILING_ROUTE = "charge"
const ENDED_ROUTE = "express"
const CALLING = "dispatch@"

export class C8CancelSeed {
  static async seed<Instance extends string, Deployment extends string>(
    engine: C8SeedEngine,
    plan: C8CancelWorldPlan<Instance, Deployment>,
  ): Promise<C8SeededCancelWorld<Instance>> {
    const calls = new C8SeedCalls(engine)
    const instanceIds: Partial<Record<Instance, string>> = {}
    for (const instance of plan.instances) {
      const definitionId = plan.definitionIds[instance.deployment]
      const started =
        instance.variables.route === FAILING_ROUTE
          ? (await C8RetrySeed.seed(engine, { definitionId, instances: [instance] })).instanceIds
          : await calls.startEach(definitionId, [instance])
      Object.assign(instanceIds, started)
    }
    const ids = instanceIds as Record<Instance, string>
    await C8CancelSeed.untilShown(calls, plan.instances, ids)
    return { instanceIds: ids }
  }

  private static async untilShown<Instance extends string>(
    calls: C8SeedCalls,
    instances: readonly C8WorldInstance<Instance>[],
    ids: Readonly<Record<Instance, string>>,
  ): Promise<void> {
    const keys = instances.map(({ businessKey }) => ids[businessKey])
    const callers = instances.filter(({ deployment }) => deployment.startsWith(CALLING))
    const expected = (instance: C8WorldInstance<Instance>) =>
      instance.variables.route === ENDED_ROUTE ? "COMPLETED" : "ACTIVE"
    await calls.until("each instance of the cancel world as it waits or ended", async () => {
      const shown = await calls.post<Instances>("/process-instances/search", {
        filter: { processInstanceKey: { $in: keys } },
        page: { limit: 100 },
      })
      const called = await calls.post<Instances>("/process-instances/search", {
        filter: {
          parentProcessInstanceKey: { $in: callers.map(({ businessKey }) => ids[businessKey]) },
        },
        page: { limit: 100 },
      })
      const stateOf = (key: string) =>
        shown.items.find((item) => item.processInstanceKey === key)?.state
      const settled = instances.every(
        (instance) => stateOf(ids[instance.businessKey]) === expected(instance),
      )
      const callsShown = callers.every(({ businessKey }) =>
        called.items.some((item) => item.parentProcessInstanceKey === ids[businessKey]),
      )
      return settled && callsShown ? true : undefined
    })
  }
}
