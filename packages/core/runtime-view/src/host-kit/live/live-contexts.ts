import type { LiveContext } from "../../core/index.js"
import type { Connection } from "../connections/connection.js"
import { TimerScheduler } from "./timer-scheduler.js"

export class LiveContexts {
  private readonly scheduler = new TimerScheduler()

  constructor(private readonly log: (line: string) => void) {}

  of(connection: Connection): LiveContext {
    return {
      switch: connection.live,
      scheduler: this.scheduler,
      lane: connection.lane,
      random: Math.random,
      log: (line) => {
        this.log(`${connection.target.name}: ${line}`)
      },
    }
  }
}
