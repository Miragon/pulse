import type {
  DefinitionRef,
  InstanceDetail,
  InstanceSummary,
  ProcessRuntime,
  WaitState,
} from "@miragon/pulse-engine-core"
import type { BpmnDialect } from "./bpmn-dialect.js"
import type { EngineCommands } from "./engine-commands.js"

export interface AccessTokens {
  readonly renewable: boolean
  token(): Promise<string | undefined>
  rejected(sent: string): Promise<boolean>
}

export type EngineCredentials =
  | { readonly kind: "none" }
  | { readonly kind: "basic"; readonly username: string; readonly password: string }
  | {
      readonly kind: "clientCredentials"
      readonly tokenEndpoint: string
      readonly clientId: string
      readonly clientSecret: string
      readonly audience?: string
      readonly scopes?: readonly string[]
    }
  | {
      readonly kind: "signedIn"
      readonly tokens: AccessTokens
      readonly tokenEndpoint: string
    }

export interface EngineConnection {
  readonly endpoint: string
  readonly credentials: EngineCredentials
  readonly timeoutMs?: number
  readonly readOnly?: boolean
}

export interface EngineWebUi {
  readonly name: string
  overviewUrl(): string
  instanceUrl(instance: InstanceSummary): string
  definitionUrl(definition: DefinitionRef): string
}

export interface EngineCli {
  triggerCommand(detail: InstanceDetail, waitState: WaitState): string | undefined
}

export type CliTarget =
  | { readonly kind: "profile"; readonly name: string; readonly endpoint: string }
  | { readonly kind: "endpoint"; readonly endpoint: string }

export interface EngineAdapter {
  readonly bpmn: BpmnDialect
  readonly localEndpoint?: string
  runtime(connection: EngineConnection): ProcessRuntime
  commands(connection: EngineConnection): EngineCommands | undefined
  webUi(webUiUrl: string): EngineWebUi | undefined
  cli(target: CliTarget): EngineCli | undefined
}
