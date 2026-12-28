import {
  EngineLane,
  LiveSwitch,
  type Attention,
  type LocalSources,
  type Panel,
  type PanelContext,
  type PanelEffects,
  type Rebinding,
  type Resumable,
} from "../../../src/core/index.js"
import type { BackLink, HostMessage, PanelState } from "../../../src/core/protocol/index.js"
import {
  EngineBulkRuns,
  HostedPanel,
  LiveContexts,
  type Connection,
  type PanelHosting,
} from "../../../src/host-kit/index.js"
import { LOCAL_TARGET } from "./local-target.js"
import { StubPanel } from "./stub-panel.js"

export function connectionTo(name: string, given: Partial<Connection> = {}): Connection {
  return {
    target: { ...LOCAL_TARGET, name },
    badge: { name, environment: "local", host: "localhost:8080" },
    lane: new EngineLane(),
    live: new LiveSwitch("on"),
    ...given,
  } as unknown as Connection
}

export class HostedFixture<Session extends Panel & Resumable & Rebinding<Session>> {
  readonly messages: HostMessage[] = []
  readonly logged: string[] = []
  readonly engines = new Map<string, Connection>()
  readonly effects: { readonly engine: string }[] = []
  readonly hosting: PanelHosting
  readonly hosted: HostedPanel<Session>
  back: BackLink | undefined
  shown = true
  attention: Attention = "watched"

  constructor(
    readonly connection: Connection,
    createSession: (context: PanelContext) => Session,
    sources?: LocalSources,
  ) {
    this.engines.set(connection.target.name, connection)
    this.hosting = {
      live: new LiveContexts((line) => this.logged.push(line)),
      bulkRuns: new EngineBulkRuns(),
      sources,
      effectsFor: (current) => {
        this.effects.push({ engine: current.target.name })
        return {} as PanelEffects
      },
      backOf: () => this.back,
    }
    const surface = {
      isShown: () => this.shown,
      attention: () => this.attention,
      show: (message: HostMessage) => {
        this.messages.push(message)
      },
    }
    this.hosted = new HostedPanel(surface, connection, createSession, this.hosting)
  }

  static stubbed(
    connection = connectionTo("shop-dev"),
    sources?: LocalSources,
  ): HostedFixture<StubPanel> {
    return new HostedFixture(connection, (context) => new StubPanel(context), sources)
  }

  get states(): PanelState[] {
    return this.messages.map((message) => message.state)
  }

  reload(...connections: readonly Connection[]): void {
    this.engines.clear()
    for (const connection of connections) {
      this.engines.set(connection.target.name, connection)
    }
    this.hosted.follow({ byName: (name) => this.engines.get(name) })
  }
}
