import type { InstanceCount } from "@miragon/pulse-engine-core"
import type { InstanceScope, ScopeCounts } from "../protocol/index.js"

export class ScopeCount {
  static of(counts: ScopeCounts, scope: InstanceScope): InstanceCount {
    const count = counts[scope]
    return counts.atLeast?.includes(scope) === true ? { count, atLeast: true } : { count }
  }
}
