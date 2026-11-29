import {
  StatePublisher,
  type BulkRuns,
  type LocalSources,
  type Panel,
  type PanelContext,
  type PanelEffects,
  type Rebinding,
  type Resumable,
} from "@miragon/pulse-runtime-view/core"
import { MessageGuards, type BackLink, type PanelState } from "@miragon/pulse-runtime-view/protocol"
import { connectThemeBridge } from "@miragon/modeler-shell/vscode/extension"
import * as vscode from "vscode"
import { type Connection, PanelBinding, PanelTitle } from "@miragon/pulse-runtime-view/host-kit"
import type { LiveWiring } from "../live/live-wiring.js"

export type SessionFactory<Session> = (context: PanelContext) => Session

type EffectsFactory = (connection: Connection) => PanelEffects

export interface PanelNavigation {
  readonly effectsFor: EffectsFactory
  readonly backOf: () => BackLink | undefined
  readonly sources: LocalSources | undefined
  readonly live: LiveWiring
  readonly bulkRunsFor: (connection: Connection) => BulkRuns
}

export const THEMES = { themes: ["light", "dark"] } as const

export class OpenPanel<Session extends Panel & Resumable & Rebinding<Session>>
  implements vscode.Disposable
{
  private readonly binding: PanelBinding<Session>
  private readonly publish: (state: PanelState) => void
  private readonly subscriptions: vscode.Disposable[]

  constructor(
    readonly panel: vscode.WebviewPanel,
    private connection: Connection,
    createSession: SessionFactory<Session>,
    private readonly navigation: PanelNavigation,
  ) {
    const fallbackTitle = panel.title
    const publisher = new StatePublisher((message) => {
      panel.title = PanelTitle.of(message.state, fallbackTitle)
      const back = navigation.backOf()
      void panel.webview.postMessage(back === undefined ? message : { ...message, back })
    })
    this.publish = (state) => {
      publisher.publish(state)
    }
    this.binding = new PanelBinding(createSession(this.contextFor(connection)), this.publish)
    this.subscriptions = [
      panel.webview.onDidReceiveMessage((message: unknown) => {
        this.receive(message)
      }),
      panel.onDidChangeViewState(() => {
        this.attend()
      }),
      navigation.live.attention.onDidChange(() => {
        this.attend()
      }),
      vscode.Disposable.from(connectThemeBridge(vscode, panel, THEMES)),
    ]
    this.attend()
  }

  get session(): Session {
    return this.binding.session
  }

  get engineName(): string {
    return this.connection.target.name
  }

  rebind(connection: Connection): void {
    if (connection === this.connection && !this.binding.isGone) {
      return
    }
    this.connection = connection
    this.binding.rebind(this.contextFor(connection))
    if (this.panel.visible && !connection.lane.isBlocked) {
      void this.binding.resume()
    }
    this.attend()
  }

  lose(): void {
    this.binding.lose(this.connection.badge)
  }

  nudgeLocal(): void {
    if (this.connection.badge.environment === "local") {
      this.binding.nudge()
    }
  }

  dispose(): void {
    this.binding.dispose()
    for (const subscription of this.subscriptions) {
      subscription.dispose()
    }
  }

  private receive(message: unknown): void {
    if (!MessageGuards.isWebviewIntent(message)) {
      return
    }
    if (message.type === "activity") {
      this.navigation.live.attention.noteActivity()
      return
    }
    void this.binding.handle(message)
  }

  private attend(): void {
    this.binding.attend(this.navigation.live.attention.of(this.panel.visible))
  }

  private contextFor(connection: Connection): PanelContext {
    return {
      runtime: connection.runtime,
      engine: connection.badge,
      diagrams: connection.diagrams,
      definitions: connection.definitions,
      effects: this.navigation.effectsFor(connection),
      publish: this.publish,
      now: () => new Date(),
      wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
      ...(connection.commands === undefined ? {} : { commands: connection.commands }),
      ...(connection.cli === undefined ? {} : { cli: connection.cli }),
      ...(this.navigation.sources === undefined ? {} : { sources: this.navigation.sources }),
      live: this.navigation.live.contextFor(connection),
      bulkRuns: this.navigation.bulkRunsFor(connection),
    }
  }
}
