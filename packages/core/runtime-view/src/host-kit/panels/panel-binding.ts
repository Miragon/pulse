import type {
  Attention,
  Panel,
  PanelContext,
  PanelEnd,
  Rebinding,
  Resumable,
} from "../../core/index.js"
import type { EngineBadge, PanelState, Problem, WebviewIntent } from "../../core/protocol/index.js"

export class PanelBinding<Session extends Panel & Resumable & Rebinding<Session>> {
  private gone: EngineBadge | undefined
  private ended = false

  constructor(
    private current: Session,
    private readonly publish: (state: PanelState) => void,
  ) {}

  get session(): Session {
    return this.current
  }

  get isGone(): boolean {
    return this.gone !== undefined
  }

  static goneProblem(engine: string): Problem {
    return {
      title: `Pulse has no engine named ${engine}.`,
      detail: `Check your project file and your CLI config. This view keeps what you set and reads ${engine} again once Pulse lists it.`,
      canEditConnection: false,
    }
  }

  handle(intent: WebviewIntent): Promise<void> {
    if (this.gone === undefined || intent.type === "holdLiveUpdates") {
      return this.current.handle(intent)
    }
    if (intent.type === "ready") {
      return this.startedAnew(this.gone)
    }
    if (intent.type === "refresh") {
      this.showGone(this.gone)
    }
    return Promise.resolve()
  }

  resume(): Promise<void> {
    if (this.gone === undefined) {
      return this.current.resumeKept()
    }
    this.showGone(this.gone)
    return Promise.resolve()
  }

  attend(attention: Attention): void {
    if (this.gone === undefined) {
      this.current.attend(attention)
    }
  }

  nudge(): void {
    if (this.gone === undefined) {
      this.current.nudge()
    }
  }

  rebind(context: PanelContext): Session {
    const next = this.current.rebound(context)
    this.end("rebound")
    this.current = next
    this.ended = false
    this.gone = undefined
    return next
  }

  lose(engine: EngineBadge): void {
    if (this.gone !== undefined) {
      return
    }
    this.end("rebound")
    this.gone = engine
    this.showGone(engine)
  }

  dispose(): void {
    this.end("closed")
  }

  private end(end: PanelEnd): void {
    if (!this.ended) {
      this.ended = true
      this.current.dispose(end)
    }
  }

  private startedAnew(engine: EngineBadge): Promise<void> {
    const released = this.current.handle({ type: "holdLiveUpdates", held: false })
    this.showGone(engine)
    return released
  }

  private showGone(engine: EngineBadge): void {
    this.publish({ status: "failed", problem: PanelBinding.goneProblem(engine.name), engine })
  }
}
