import type { WebviewIntent } from "../protocol/index.js"
import type { Attention } from "../refresh/live-context.js"
import type { PanelContext } from "./panel-context.js"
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

export interface Rebinding<Session> {
  rebound(context: PanelContext): Session
}

export interface BoundPanel extends Panel, Resumable, Rebinding<BoundPanel> {}
