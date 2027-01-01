import type { BpmnProcessId, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import type { InstanceStateWord } from "../mapping/state-words.js"
import type { InstanceNotSelected } from "../selection/instance-selection.js"

export type WatchCondition =
  { readonly kind: "ended" | "incident" } | { readonly kind: "activity"; readonly id: string }

export type WatchOutcome =
  | { readonly kind: "held"; readonly id: InstanceId; readonly until: WatchCondition }
  | { readonly kind: "incident"; readonly id: InstanceId }
  | {
      readonly kind: "ended"
      readonly id: InstanceId
      readonly state: InstanceStateWord
      readonly truncated: boolean
    }
  | { readonly kind: "pending"; readonly id: InstanceId; readonly truncated: boolean }
  | { readonly kind: "instance-missing"; readonly id: InstanceId }
  | {
      readonly kind: "elements-unknown"
      readonly id: InstanceId
      readonly unknown: readonly ElementId[]
      readonly elementIds: readonly string[]
      readonly bpmnProcessIds: readonly BpmnProcessId[]
    }
  | InstanceNotSelected

export interface InstanceLook {
  readonly settled: boolean
  readonly outcome: WatchOutcome
}
