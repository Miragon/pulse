import type { InstanceDetail } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { WORLD_INSTANCES, WORLD_LOCAL_VARIABLE, type WorldInstance } from "../world/world.js"

class DetailLists {
  static cut(detail: InstanceDetail): string[] {
    return Object.entries(detail.truncated).flatMap(([list, cut]) => (cut ? [list] : []))
  }

  static missingVariables(detail: InstanceDetail, instance: WorldInstance): string[] {
    const local = instance.businessKey === WORLD_LOCAL_VARIABLE.instance
    const expected = [
      ...Object.keys(instance.variables),
      ...(local ? [WORLD_LOCAL_VARIABLE.name] : []),
    ]
    const held = new Set(detail.variables.map((variable) => variable.name))
    return expected.filter((name) => !held.has(name))
  }
}

const detailListsWhole: ConformanceCase = {
  name: CASE.detailListsWhole,
  async run(harness) {
    for (const instance of WORLD_INSTANCES) {
      const { businessKey } = instance
      const detail = Ensure.defined(
        await harness.runtime.getInstanceDetail(harness.world.instanceIds[businessKey]),
        this.name,
        `no detail for ${businessKey}`,
      )
      const cut = DetailLists.cut(detail)
      Ensure.that(
        cut.length === 0,
        this.name,
        `${businessKey} says ${cut.join(", ")} cut, which the engine holds whole`,
      )
      const missing = DetailLists.missingVariables(detail, instance)
      Ensure.that(
        missing.length === 0,
        this.name,
        `${businessKey} says its variables are whole but lacks ${missing.join(", ")}`,
      )
    }
  },
}

export const DETAIL_LIST_LAWS: readonly ConformanceCase[] = [detailListsWhole]
