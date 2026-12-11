import type { TokenSource } from "@miragon/pulse-http"
import { clientCredentialsTokens } from "@miragon/pulse-http/oauth"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"

export type ClientCredentials = Extract<EngineCredentials, { readonly kind: "clientCredentials" }>

interface KeptSource {
  readonly settings: string
  readonly source: TokenSource
}

const TOKEN_TIMEOUT_MS = 30_000

export class ClientTokens {
  private readonly sources = new Map<string, KeptSource>()

  constructor(
    private readonly send: typeof fetch,
    private readonly now: () => number = () => Date.now(),
  ) {}

  of(endpoint: string, credentials: ClientCredentials, deadlineMs: number): TokenSource {
    const client = JSON.stringify([endpoint, credentials.tokenEndpoint, credentials.clientId])
    const timeoutMs = Math.min(deadlineMs, TOKEN_TIMEOUT_MS)
    const settings = ClientTokens.settingsOf(credentials, timeoutMs)
    const kept = this.sources.get(client)
    if (kept?.settings === settings) {
      return kept.source
    }
    const source = this.created(credentials, timeoutMs)
    this.sources.set(client, { settings, source })
    return source
  }

  private created(credentials: ClientCredentials, timeoutMs: number): TokenSource {
    const { tokenEndpoint, clientId, clientSecret, audience, scopes } = credentials
    const { send, now } = this
    return clientCredentialsTokens({
      endpoint: { url: tokenEndpoint, clientId, clientSecret, clientAuth: "post" },
      grant: {
        type: "client_credentials",
        ...(audience === undefined ? {} : { audience }),
        ...(scopes === undefined ? {} : { scopes }),
      },
      platform: { fetch: (input, init) => send(input, init), now: () => now() },
      limits: { timeoutMs },
    })
  }

  private static settingsOf(credentials: ClientCredentials, timeoutMs: number): string {
    const { clientSecret, audience, scopes } = credentials
    return JSON.stringify([clientSecret, audience ?? null, [...(scopes ?? [])].sort(), timeoutMs])
  }
}
