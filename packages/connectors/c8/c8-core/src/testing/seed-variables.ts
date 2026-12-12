import type { C8SeedEngine, C8WorldInstance } from "./c8-world.js"
import { C8SeedCalls } from "./seed-calls.js"

export interface C8VariableWorldPlan<Instance extends string> {
  readonly definitionId: string
  readonly instances: readonly C8WorldInstance<Instance>[]
}

export interface C8SeededVariableWorld<Instance extends string> {
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface Variables {
  readonly items: readonly { readonly processInstanceKey: string }[]
}

interface Instances {
  readonly items: readonly { readonly processInstanceKey: string; readonly state: string }[]
}

const ENDED_ROUTE = "express"

export class C8VariableSeed {
  static async seed<Instance extends string>(
    engine: C8SeedEngine,
    plan: C8VariableWorldPlan<Instance>,
  ): Promise<C8SeededVariableWorld<Instance>> {
    const calls = new C8SeedCalls(engine)
    const instanceIds = await calls.startEach(plan.definitionId, plan.instances)
    const expected = plan.instances.map(
      ({ businessKey, variables }) =>
        [instanceIds[businessKey], Object.keys(variables).length] as const,
    )
    await calls.until("the variables of each variable instance", async () => {
      const { items } = await calls.post<Variables>("/variables/search", {
        filter: { processInstanceKey: { $in: expected.map(([key]) => key) } },
        page: { limit: 100 },
      })
      const exported = (key: string) => items.filter((item) => item.processInstanceKey === key)
      return expected.every(([key, count]) => exported(key).length >= count) ? true : undefined
    })
    await C8VariableSeed.untilShown(calls, plan.instances, instanceIds)
    return { instanceIds }
  }

  private static async untilShown<Instance extends string>(
    calls: C8SeedCalls,
    instances: readonly C8WorldInstance<Instance>[],
    ids: Readonly<Record<Instance, string>>,
  ): Promise<void> {
    const keys = instances.map(({ businessKey }) => ids[businessKey])
    const expected = (instance: C8WorldInstance<Instance>) =>
      instance.variables.route === ENDED_ROUTE ? "COMPLETED" : "ACTIVE"
    await calls.until("each variable instance as it waits or ended", async () => {
      const { items } = await calls.post<Instances>("/process-instances/search", {
        filter: { processInstanceKey: { $in: keys } },
        page: { limit: 100 },
      })
      const stateOf = (key: string) => items.find((item) => item.processInstanceKey === key)?.state
      const settled = instances.every(
        (instance) => stateOf(ids[instance.businessKey]) === expected(instance),
      )
      return settled ? true : undefined
    })
  }
}
