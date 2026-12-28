import type { Attention, BoundPanel, PanelContext, PanelEnd } from "../../../src/core/index.js"
import type { WebviewIntent } from "../../../src/core/protocol/index.js"

export class StubPanel implements BoundPanel {
  readonly intents: WebviewIntent[] = []
  readonly attended: Attention[] = []
  readonly ends: (PanelEnd | undefined)[] = []
  nudged = 0
  resumed = 0
  next: StubPanel | undefined

  constructor(readonly context: PanelContext) {}

  get handled(): WebviewIntent["type"][] {
    return this.intents.map((intent) => intent.type)
  }

  handle(intent: WebviewIntent): Promise<void> {
    this.intents.push(intent)
    return Promise.resolve()
  }

  resumeKept(): Promise<void> {
    this.resumed += 1
    return Promise.resolve()
  }

  attend(attention: Attention): void {
    this.attended.push(attention)
  }

  nudge(): void {
    this.nudged += 1
  }

  dispose(end?: PanelEnd): void {
    this.ends.push(end)
  }

  rebound(context: PanelContext): StubPanel {
    this.next = new StubPanel(context)
    return this.next
  }
}
