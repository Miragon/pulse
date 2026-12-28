import {
  StatePublisher,
  type Attention,
  type LocalSources,
  type Panel,
  type PanelContext,
  type PanelEffects,
  type Rebinding,
  type Resumable,
} from "../../core/index.js"
import type { BackLink, HostMessage, PanelState } from "../../core/protocol/index.js"
import type { Connection, EngineLookup } from "../connections/connection.js"
import type { EngineBulkRuns } from "../connections/engine-bulk-runs.js"
import type { LiveContexts } from "../live/live-contexts.js"
import { PageHolds } from "./page-holds.js"
import type { PageIntent } from "./page-intents.js"
import { PanelBinding } from "./panel-binding.js"

const ONLY_PAGE = "page"

export type SessionFactory<Session> = (context: PanelContext) => Session

export interface PanelSurface {
  isShown(): boolean
  attention(): Attention
  show(message: HostMessage): void
}

export interface PanelHosting {
  readonly live: LiveContexts
  readonly bulkRuns: EngineBulkRuns
  readonly sources: LocalSources | undefined
  readonly effectsFor: (connection: Connection) => PanelEffects
  readonly backOf: () => BackLink | undefined
}

export class HostedPanel<Session extends Panel & Resumable & Rebinding<Session>> {
  private readonly binding: PanelBinding<Session>
  private readonly holds = new PageHolds()
  private readonly publish: (state: PanelState) => void

  constructor(
    private readonly surface: PanelSurface,
    private connection: Connection,
    createSession: SessionFactory<Session>,
    private readonly hosting: PanelHosting,
  ) {
    const publisher = new StatePublisher((message) => {
      const back = hosting.backOf()
      surface.show(back === undefined ? message : { ...message, back })
    })
    this.publish = (state) => {
      publisher.publish(state)
    }
    this.binding = new PanelBinding(createSession(this.contextFor(connection)), this.publish)
  }

  get session(): Session {
    return this.binding.session
  }

  handle(intent: PageIntent, page = ONLY_PAGE): Promise<void> {
    switch (intent.type) {
      case "holdLiveUpdates":
        return this.binding.handle({ ...intent, held: this.holds.hold(page, intent.held) })
      case "ready":
        this.holds.release(page)
        return this.holds.isHeld ? this.binding.resume() : this.binding.handle(intent)
      default:
        return this.binding.handle(intent)
    }
  }

  pageClosed(page: string): void {
    if (this.holds.release(page)) {
      void this.binding.handle({ type: "holdLiveUpdates", held: false })
    }
  }

  follow(engines: EngineLookup): void {
    const connection = engines.byName(this.connection.target.name)
    if (connection === undefined) {
      this.binding.lose(this.connection.badge)
    } else {
      this.rebind(connection)
    }
  }

  rebind(connection: Connection): void {
    if (connection !== this.connection || this.binding.isGone) {
      this.connection = connection
      this.binding.rebind(this.contextFor(connection))
      if (this.surface.isShown() && !connection.lane.isBlocked) {
        void this.binding.resume()
      }
    }
    this.attend()
  }

  attend(attention = this.surface.attention()): void {
    this.binding.attend(attention)
  }

  nudgeLocal(): void {
    if (this.connection.badge.environment === "local") {
      this.binding.nudge()
    }
  }

  dispose(): void {
    this.binding.dispose()
  }

  private contextFor(connection: Connection): PanelContext {
    const { live, bulkRuns, sources, effectsFor } = this.hosting
    return {
      runtime: connection.runtime,
      engine: connection.badge,
      diagrams: connection.diagrams,
      definitions: connection.definitions,
      effects: effectsFor(connection),
      publish: this.publish,
      now: () => new Date(),
      wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
      ...(connection.commands === undefined ? {} : { commands: connection.commands }),
      ...(connection.cli === undefined ? {} : { cli: connection.cli }),
      ...(sources === undefined ? {} : { sources }),
      live: live.of(connection),
      bulkRuns: bulkRuns.of(connection.target),
    }
  }
}
