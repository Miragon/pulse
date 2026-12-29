import type { LiveContexts } from "@miragon/pulse-runtime-view/host-kit"
import type { WindowAttention } from "./window-attention.js"

export interface LiveWiring {
  readonly attention: WindowAttention
  readonly contexts: LiveContexts
}
