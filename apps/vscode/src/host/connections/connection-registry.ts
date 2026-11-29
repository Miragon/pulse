import * as vscode from "vscode"
import {
  type Connection,
  type ConnectionBuilder,
  type CredentialStore,
  type DiscoveredTargets,
  EngineLanes,
  EngineReloads,
  LivePolicy,
  EnvironmentClassifier,
  type LaneRequest,
  TimerScheduler,
  type TargetsProblem,
} from "@miragon/pulse-runtime-view/host-kit"
import { PulseSettings } from "./pulse-settings.js"
import type { TargetDiscovery } from "./target-discovery.js"

const ACTIVE_KEY = "pulse.activeEngine"

interface ReadEngines {
  readonly discovered: DiscoveredTargets
  readonly requests: readonly LaneRequest[]
}

export interface EngineSources {
  readonly builder: ConnectionBuilder
  readonly discovery: TargetDiscovery
}

export type ReloadLog = Pick<vscode.LogOutputChannel, "error">

export class ConnectionRegistry implements vscode.Disposable {
  private connections: readonly Connection[] = []
  private problems: readonly TargetsProblem[] = []
  private readonly changed = new vscode.EventEmitter<void>()
  readonly onDidChange = this.changed.event
  private readonly written = new vscode.EventEmitter<void>()
  readonly onDidWrite = this.written.event
  private readonly lanes = new EngineLanes()
  private readonly reloads: EngineReloads<ReadEngines>

  constructor(
    private readonly state: vscode.Memento,
    private readonly credentials: CredentialStore,
    private readonly sources: EngineSources,
    log: ReloadLog,
  ) {
    this.reloads = new EngineReloads(
      {
        read: () => this.read(),
        apply: (engines) => {
          this.apply(engines)
        },
        failed: (error) => {
          log.error(`reload failed: ${String(error)}`)
        },
      },
      new TimerScheduler(),
    )
  }

  reload(): Promise<void> {
    return this.reloads.now()
  }

  reloadSoon(): void {
    this.reloads.soon()
  }

  applyLiveSettings(): void {
    const live = PulseSettings.liveUpdates()
    for (const connection of this.connections) {
      connection.live.set(LivePolicy.settingFor(connection.badge.environment, live))
    }
  }

  all(): readonly Connection[] {
    return this.connections
  }

  configurationProblems(): readonly TargetsProblem[] {
    return this.problems
  }

  byName(name: string): Connection | undefined {
    return this.connections.find((connection) => connection.target.name === name)
  }

  active(): Connection | undefined {
    const name = this.state.get<string>(ACTIVE_KEY)
    return (name === undefined ? undefined : this.byName(name)) ?? this.connections[0]
  }

  noteWrite(): void {
    for (const connection of this.connections) {
      connection.definitions.forget()
    }
    this.written.fire()
  }

  async activate(name: string): Promise<void> {
    await this.state.update(ACTIVE_KEY, name)
    this.changed.fire()
  }

  dispose(): void {
    this.reloads.dispose()
    this.changed.dispose()
    this.written.dispose()
  }

  private async read(): Promise<ReadEngines> {
    const discovered = await this.sources.discovery.discover()
    const requests = await Promise.all(
      discovered.targets.map(async (target) => ({
        target,
        credentials: await this.credentials.read(target),
      })),
    )
    return { discovered, requests }
  }

  private apply({ discovered, requests }: ReadEngines): void {
    const environments = PulseSettings.environments()
    const writes = PulseSettings.writes()
    const live = PulseSettings.liveUpdates()
    this.connections = this.lanes
      .assign(requests)
      .map(({ target, credentials, lane }) =>
        this.sources.builder.build(
          target,
          credentials,
          EnvironmentClassifier.classify(target, environments),
          { writes, live, lane },
        ),
      )
    this.problems = discovered.problems
    this.changed.fire()
  }
}
