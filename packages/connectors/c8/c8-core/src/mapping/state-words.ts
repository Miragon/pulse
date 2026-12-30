import type { InstanceState } from "@miragon/pulse-engine-core"

export type InstanceStateWord = "ACTIVE" | "SUSPENDED" | "COMPLETED" | "TERMINATED"

const WORDS: Readonly<Record<InstanceState, InstanceStateWord>> = {
  running: "ACTIVE",
  suspended: "SUSPENDED",
  completed: "COMPLETED",
  terminated: "TERMINATED",
}

export class StateWords {
  static of(state: InstanceState): InstanceStateWord {
    return WORDS[state]
  }

  static runs(state: InstanceState): boolean {
    return state === "running" || state === "suspended"
  }
}
