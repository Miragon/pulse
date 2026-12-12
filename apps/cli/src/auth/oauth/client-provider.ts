/**
 * The AuthProvider of the client credentials grant on a Camunda 8 cluster or an engine of the
 * Camunda 7 REST API (#929): Bearer tokens from
 * @miragon/pulse-http/oauth's `clientCredentialsTokens`, asked with the client's id and secret in
 * the form (`post`, as the MCP server asks), renewed by the shared policy and after a 401 to a
 * token old enough, and kept in the client's file of the token directory (client-store.ts), so
 * every run of the client takes one token, and a failed request holds for every run until its
 * hold ends. A held run keeps a stored token that has not expired while the hold passes by itself
 * (no answer, a 5xx, a 408, a 425, a rate limit), as the package keeps one; a refusal fails it
 * (`heldRun`). `--dry-run` shows the token the run would send, else the token request it would
 * send first, the secret masked, or the failure a hold repeats.
 */

import { bearerCredential, type Credential, type TokenSource } from "@miragon/pulse-http"
import { clientCredentialsTokens, EXPIRY, isDue, TokenFailure } from "@miragon/pulse-http/oauth"
import type { ClientCredentialsConfig } from "../../config/types.js"
import type { AuthPreview, AuthProvider, Principal } from "../types.js"
import { clientTokenError } from "./client-errors.js"
import {
  clientStore,
  clientTokenPath,
  HeldFailure,
  heldRun,
  type HeldRun,
  readClientFile,
  withLifetime,
} from "./client-store.js"
import { iso, owner } from "./errors.js"
import { limitsOf, platformOf, shownUrl } from "./http.js"
import type { OAuthDeps } from "./types.js"

/** The form of the token request as `--dry-run` shows it: the secret masked, always. */
function tokenForm(config: ClientCredentialsConfig): string {
  const { clientId, audience, scopes } = config
  const form = new URLSearchParams({ grant_type: "client_credentials" })
  if (audience !== undefined) form.set("audience", audience)
  if (scopes.length > 0) form.set("scope", scopes.join(" "))
  form.set("client_id", clientId)
  return `${form.toString()}&client_secret=***`
}

class ClientCredentialsProvider implements AuthProvider {
  readonly type = "clientCredentials"
  readonly principal: Principal
  /** A bearer credential over the client's token, renewed by the shared policy. */
  readonly credential: Credential = bearerCredential({
    renewable: true,
    token: () => this.token(),
    rejected: (sent) => this.rejected(sent),
  })
  private readonly path: Promise<string>
  private readonly tokens: TokenSource
  /** The token a 401 refused, which a held run never sends again. */
  private refused: string | undefined

  constructor(
    private readonly config: ClientCredentialsConfig,
    private readonly deps: OAuthDeps,
    private readonly engine: Engine,
  ) {
    this.principal = {
      user: config.clientId,
      source: `client credentials of ${owner(config.profile)}`,
    }
    this.path = clientTokenPath(config, deps)
    const { tokenEndpoint, clientId, clientSecret, audience, scopes } = config
    this.tokens = clientCredentialsTokens({
      endpoint: { url: tokenEndpoint, clientId, clientSecret, clientAuth: "post" },
      grant: {
        type: "client_credentials",
        ...(audience === undefined ? {} : { audience }),
        scopes,
      },
      platform: platformOf(deps),
      store: clientStore(this.path, deps),
      policy: EXPIRY,
      limits: limitsOf(deps),
    })
  }

  /** The stored token a held run still sends (`heldRun`), unless a 401 of this run refused it. */
  private kept(held: HeldRun): string | undefined {
    const token = held.kept?.accessToken
    return token === this.refused ? undefined : token
  }

  private async token(): Promise<string | undefined> {
    try {
      return await this.tokens.token()
    } catch (error) {
      const failure = error instanceof HeldFailure ? error.run.failure : error
      const kept = error instanceof HeldFailure ? this.kept(error.run) : undefined
      if (kept !== undefined) return kept
      if (!(failure instanceof TokenFailure)) throw error
      throw clientTokenError(failure, this.config, this.deps)
    }
  }

  private rejected(sent: string): Promise<boolean> {
    this.refused = sent
    return this.tokens.rejected(sent)
  }

  /** The preview of a held run: the stored token it still sends, else the failure it repeats. */
  private heldPreview(held: HeldRun): AuthPreview {
    const { message, code, details } = clientTokenError(held.failure, this.config, this.deps)
    const { kept } = held
    if (kept === undefined) {
      const note = `${message}; the request would fail with ${code}. ${details.hint ?? ""}`
      return { headers: {}, note: note.trim() }
    }
    const until = iso(withLifetime(kept).expiresAt ?? kept.receivedAt)
    return {
      headers: { Authorization: `Bearer ${kept.accessToken}` },
      note: `${message}; the request goes out with the stored token, valid until ${until}.`,
    }
  }

  async preview(): Promise<AuthPreview> {
    const now = this.deps.now()
    const file = await readClientFile(await this.path, this.deps)
    const held = heldRun(file, now)
    if (held !== undefined) return this.heldPreview(held)
    const { token } = file
    if (token !== undefined && !isDue(withLifetime(token), now, EXPIRY)) {
      return { headers: { Authorization: `Bearer ${token.accessToken}` } }
    }
    return {
      headers: {},
      note: `pulse first asks for a token: POST ${shownUrl(this.config.tokenEndpoint)} with the form ${tokenForm(this.config)}.`,
    }
  }

  rejectedHint(status: number): string | undefined {
    if (status !== 401) return undefined
    const engine = this.engine
    return `The ${engine} rejected the access token of client ${this.config.clientId} from ${shownUrl(this.config.tokenEndpoint)}. pulse asks for a new token after a 401 only to a token at least 30 s old: check that the ${engine} trusts the issuer of that endpoint and the audience the token is for (auth.audience, PULSE_CLI_OAUTH_AUDIENCE).`
  }
}

/** What the hint of a refused token, a client's or a login's, calls the server that refused it. */
export type Engine = "cluster" | "engine"

export function clientCredentialsAuth(
  config: ClientCredentialsConfig,
  deps: OAuthDeps,
  engine: Engine = "cluster",
): AuthProvider {
  return new ClientCredentialsProvider(config, deps, engine)
}
