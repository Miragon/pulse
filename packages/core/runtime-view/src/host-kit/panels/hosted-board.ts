import {
  BoardPanel,
  StatePublisher,
  type BoardContext,
  type BoardEngine,
} from "../../core/index.js"
import type { HostMessage } from "../../core/protocol/index.js"
import type { EngineLookup } from "../connections/connection.js"
import type { PageIntent } from "./page-intents.js"

export type BoardFile = Pick<BoardContext, "fileName" | "read" | "navigation">

export class HostedBoard {
  private readonly session: BoardPanel

  constructor(
    file: BoardFile,
    private readonly engines: EngineLookup,
    show: (message: HostMessage) => void,
  ) {
    const publisher = new StatePublisher(show)
    this.session = new BoardPanel({
      ...file,
      engines: (names) => names.map((name) => this.engineOf(name)),
      publish: (state) => {
        publisher.publish(state)
      },
      now: () => new Date(),
    })
  }

  handle(intent: PageIntent): Promise<void> {
    return this.session.handle(intent)
  }

  reload(): void {
    void this.session.handle({ type: "refresh" })
  }

  dispose(): void {
    this.session.dispose()
  }

  private engineOf(name: string): BoardEngine {
    const connection = this.engines.byName(name)
    if (connection === undefined) {
      return { name, configured: false }
    }
    return {
      name,
      configured: true,
      badge: connection.badge,
      runtime: connection.runtime,
      definitions: connection.definitions,
    }
  }
}
