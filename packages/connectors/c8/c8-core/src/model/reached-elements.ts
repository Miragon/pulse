import type { DefinitionRef, ElementId } from "@miragon/pulse-engine-core"

export interface ReachedElements {
  readonly elementIds: readonly ElementId[]
  readonly called: readonly DefinitionRef[]
  readonly truncated: boolean
}
