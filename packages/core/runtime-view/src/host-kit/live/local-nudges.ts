import type { Connection } from "../connections/connection.js"

export interface LocalNudge {
  nudgeLocal(): void
}

const QUIET_AFTER_NUDGE_MS = 5000

export class LocalNudges {
  private lastNudge = Number.NEGATIVE_INFINITY
  private trailing: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly registry: { all(): readonly Connection[] },
    private readonly targets: readonly LocalNudge[],
  ) {}

  nudge(): void {
    const quietFor = this.lastNudge + QUIET_AFTER_NUDGE_MS - Date.now()
    if (quietFor > 0) {
      this.trailing ??= setTimeout(() => {
        this.trailing = undefined
        this.nudge()
      }, quietFor)
      return
    }
    this.lastNudge = Date.now()
    for (const connection of this.registry.all()) {
      if (connection.badge.environment === "local") {
        connection.definitions.forget()
      }
    }
    for (const target of this.targets) {
      target.nudgeLocal()
    }
  }

  dispose(): void {
    clearTimeout(this.trailing)
  }
}
