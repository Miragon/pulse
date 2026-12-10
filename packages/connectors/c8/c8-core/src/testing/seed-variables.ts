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
    return { instanceIds }
  }
}
