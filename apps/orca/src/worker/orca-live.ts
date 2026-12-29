import type { Attention } from "@miragon/pulse-runtime-view/core"
import { LiveContexts } from "@miragon/pulse-runtime-view/host-kit"

const IDLE_AFTER_MS = 15 * 60_000

type Listener = () => void

export class OrcaLive {
  readonly contexts: LiveContexts
  private readonly listeners = new Set<Listener>()
  private idle = false
  private idleTimer: ReturnType<typeof setTimeout> | undefined

  constructor(log: (line: string) => void) {
    this.contexts = new LiveContexts(log)
    this.noteActivity()
  }

  of(visible: boolean): Attention {
    if (!visible) {
      return "hidden"
    }
    return this.idle ? "idle" : "watched"
  }

  noteActivity(): void {
    const wasIdle = this.idle
    this.idle = false
    clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      this.idle = true
      this.fire()
    }, IDLE_AFTER_MS)
    if (wasIdle) {
      this.fire()
    }
  }

  onDidChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  dispose(): void {
    clearTimeout(this.idleTimer)
  }

  private fire(): void {
    for (const listener of [...this.listeners]) {
      listener()
    }
  }
}
