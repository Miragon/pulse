export type PanelEnd = "closed" | "rebound"

export interface AskingPanel {
  readonly end: PanelEnd | undefined
  onEnd(withdraw: (end: PanelEnd) => void): () => void
}

export class WriteGuard implements AskingPanel {
  private ended: PanelEnd | undefined
  private readonly listeners = new Set<(end: PanelEnd) => void>()

  get end(): PanelEnd | undefined {
    return this.ended
  }

  close(end: PanelEnd): void {
    if (!this.isOpen()) {
      return
    }
    this.ended = end
    for (const listener of this.listeners) {
      listener(end)
    }
    this.listeners.clear()
  }

  onEnd(withdraw: (end: PanelEnd) => void): () => void {
    if (this.ended !== undefined) {
      withdraw(this.ended)
      return () => undefined
    }
    this.listeners.add(withdraw)
    return () => {
      this.listeners.delete(withdraw)
    }
  }

  async answer<Answer>(ask: (panel: AskingPanel) => Promise<Answer>): Promise<Answer | undefined> {
    if (!this.isOpen()) {
      return undefined
    }
    const answer = await ask(this)
    return this.isOpen() ? answer : undefined
  }

  private isOpen(): boolean {
    return this.ended === undefined
  }
}
