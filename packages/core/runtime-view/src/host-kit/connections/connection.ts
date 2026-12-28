import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type {
  AccessTokens,
  CliTarget,
  EngineCli,
  EngineCommands,
  EngineWebUi,
} from "../../ports/index.js"
import type { DiagramCache, EngineLane, LiveSwitch, SharedDefinitions } from "../../core/index.js"
import type { EngineBadge } from "../../core/protocol/index.js"
import type { EngineTarget } from "./engine-target.js"

export type Credentials =
  | { readonly kind: "none" }
  | { readonly kind: "basic"; readonly username: string; readonly password: string }
  | { readonly kind: "clientCredentials"; readonly clientId: string; readonly clientSecret: string }
  | { readonly kind: "savedForAnotherEndpoint"; readonly savedFor: string }
  | {
      readonly kind: "signedIn"
      readonly tokens: AccessTokens
      readonly tokenEndpoint: string
      readonly identity?: string
    }
  | { readonly kind: "signedOut" }
  | { readonly kind: "signInRefused"; readonly reason: string }

export interface Connection {
  readonly target: EngineTarget
  readonly badge: EngineBadge
  readonly runtime: ProcessRuntime
  readonly diagrams: DiagramCache
  readonly definitions: SharedDefinitions
  readonly lane: EngineLane
  readonly live: LiveSwitch
  readonly commands?: EngineCommands
  readonly identity?: string
  readonly webUi?: EngineWebUi
  readonly cli?: EngineCli
}

export interface EngineLookup {
  byName(name: string): Connection | undefined
}

export interface EngineFactories {
  runtime(target: EngineTarget, credentials: Credentials): ProcessRuntime
  commands(target: EngineTarget, credentials: Credentials): EngineCommands | undefined
  canWrite(target: EngineTarget): boolean
  webUi(target: EngineTarget): EngineWebUi | undefined
  cli(target: EngineTarget, cliTarget: CliTarget): EngineCli | undefined
}
