import type { Cancel, Scheduler } from "../../core/index.js"

export interface ReloadSteps<Loaded> {
  read(): Promise<Loaded>
  apply(loaded: Loaded): void
  failed?(error: unknown): void
}

interface Waiting {
  readonly ticket: number
  readonly resolve: () => void
  readonly reject: (error: unknown) => void
}

export class EngineReloads<Loaded> {
  static readonly SETTLE_MS = 300
  private requested = 0
  private running = false
  private waiting: Waiting[] = []
  private cancel: Cancel | undefined

  constructor(
    private readonly steps: ReloadSteps<Loaded>,
    private readonly scheduler: Scheduler,
  ) {}

  soon(): void {
    this.cancel?.()
    this.cancel = this.scheduler.schedule(EngineReloads.SETTLE_MS, () => {
      this.cancel = undefined
      this.now().catch((error: unknown) => {
        this.steps.failed?.(error)
      })
    })
  }

  now(): Promise<void> {
    this.cancel?.()
    this.cancel = undefined
    this.requested += 1
    const ticket = this.requested
    const done = new Promise<void>((resolve, reject) => {
      this.waiting.push({ ticket, resolve, reject })
    })
    void this.drain()
    return done
  }

  dispose(): void {
    this.cancel?.()
    this.cancel = undefined
  }

  private async drain(): Promise<void> {
    if (this.running) {
      return
    }
    this.running = true
    while (this.waiting.length > 0) {
      await this.loadNewest()
    }
    this.running = false
  }

  private async loadNewest(): Promise<void> {
    const ticket = this.requested
    try {
      const loaded = await this.steps.read()
      if (ticket === this.requested) {
        this.steps.apply(loaded)
        this.settle(ticket, (waiting) => {
          waiting.resolve()
        })
      }
    } catch (error) {
      if (ticket === this.requested) {
        this.settle(ticket, (waiting) => {
          waiting.reject(error)
        })
      }
    }
  }

  private settle(ticket: number, answer: (waiting: Waiting) => void): void {
    const answered = this.waiting.filter((waiting) => waiting.ticket <= ticket)
    this.waiting = this.waiting.filter((waiting) => waiting.ticket > ticket)
    for (const waiting of answered) {
      answer(waiting)
    }
  }
}
