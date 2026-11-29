import type { WebviewIntent } from "../protocol/index.js"
import type { Attention } from "../refresh/live-context.js"
import type { PanelEnd } from "./write-guard.js"

export interface Panel {
  handle(intent: WebviewIntent): Promise<void>
  attend(attention: Attention): void
  nudge(): void
  dispose(end?: PanelEnd): void
}

export interface Resumable {
  resumeKept(): Promise<void>
}
