/**
 * The OAuth AuthProvider on an engine of the Camunda 7 REST API or a Camunda 8 cluster: Bearer
 * tokens from the cache of `pulse auth login`, renewed by
 * @miragon/pulse-http/oauth's `refreshingTokens` on the cache file (store.ts) under the shared
 * policy: shortly before they expire (one of unknown expiry never), and after a 401 when the token
 * is old enough for a new one to help. It never starts a login: without a usable token a command
 * fails with LOGIN_REQUIRED (exit 4) and the hint names the command a person runs in a terminal.
 * Network problems, a slow authorization server or a busy lock do not fail a command whose token
 * is still valid.
 */

import { bearerCredential, type Credential, type TokenSource } from "@miragon/pulse-http"
import { EXPIRY, isDue, refreshingTokens, TokenFailure } from "@miragon/pulse-http/oauth"
import { endpointSource } from "../../config/resolve-oauth.js"
import type { OAuthConfig } from "../../config/types.js"
import { PulseCliError } from "../../errors.js"
import type { AuthPreview, AuthProvider, Principal } from "../types.js"
import { cachePath, clientAuthOf } from "./cache.js"
import type { Engine } from "./client-provider.js"
import {
  cannotRefresh,
  inTerminal,
  iso,
  type LoginOwner,
  owner,
  profileNote,
  statusCommand,
} from "./errors.js"
import { canRefresh, isExpired, receivedAt } from "./expiry.js"
import { limitsOf, platformOf } from "./http.js"
import { type LoginStore, loginStore, recordOf } from "./store.js"
import { type TokenClient, tokenEndpointOf, tokenError } from "./token.js"
import type { CachedLogin, OAuthDeps } from "./types.js"

/** The cache of a login, read once, and the token source over it. */
interface Opened {
  readonly store: LoginStore
  readonly tokens: TokenSource
  /** The login of the first reading. */
  readonly login: CachedLogin
}

function bearer(login: CachedLogin): Readonly<Record<string, string>> {
  return { Authorization: `Bearer ${login.accessToken}` }
}

function who(login: CachedLogin | undefined): string {
  return login?.user ?? login?.subject ?? "an unknown user"
}

/** A token the server refused: whose login, whether a 401 renewed it, which server refused it. */
interface Refusal {
  readonly config: OAuthConfig
  readonly login: CachedLogin | undefined
  readonly renewed: boolean
  readonly engine: Engine
}

/** The hint of a 403: an engine's gateway or authorization, a cluster's authorization of the user. */
function forbiddenHint(refusal: Refusal, user: string): string {
  if (refusal.engine === "cluster") {
    return `The cluster refused this read to the login of ${user}: grant the user the read of the cluster's resources, and check that the cluster takes the token as the user's, not the client's. \`pulse guide auth\` says how.`
  }
  return `The gateway or the engine refused the OAuth access token of ${user}. A JWT gateway answers 403 when the token's audience or scopes do not fit (e.g. "Audiences in Jwt are not allowed"): check the audience mapper or auth.audience and auth.scopes; otherwise the user lacks an engine authorization.`
}

/** The hint of a 401: whose issuer, and on a cluster which audience, the server must accept. */
function unauthorizedHint({ config, renewed, engine }: Refusal, user: string): string {
  const again = renewed ? ", also after refreshing it" : ""
  const issuer = `exactly the issuer pulse logged in with (auth.issuer: ${config.issuer ?? "not set"}; localhost and 127.0.0.1 are different issuers)`
  const [server, expects] =
    engine === "cluster"
      ? [
          "The cluster",
          `the cluster must accept the tokens of ${issuer} for one of its audiences (an audience mapper of the client, or auth.audience where the identity provider takes it)`,
        ]
      : ["The engine (or the gateway in front of it)", `the gateway must expect ${issuer}`]
  return `${server} rejected the OAuth access token of ${user}${again}. The authorization server issued it, but it is not accepted here: ${expects}, and its clock must agree; \`${statusCommand(config)}\` shows scopes and expiry. If the login was revoked, run ${inTerminal(config)}.`
}

function rejectedHint(refusal: Refusal, status: number): string | undefined {
  const user = `${who(refusal.login)} ${profileNote(refusal.config.profile)}`
  if (status === 403) return forbiddenHint(refusal, user)
  return status === 401 ? unauthorizedHint(refusal, user) : undefined
}

/**
 * Why the cached access token is due, for a note: a receipt later than the clock (a clock that
 * stepped back cannot tell its age; a token of unknown expiry is due only then), else its expiry.
 */
function dueNote(login: CachedLogin, now: number, expired: boolean): string {
  const received = receivedAt(login)
  if (now < received || login.expiresAt === null) {
    return `was received at ${iso(received)} (later than this machine's clock shows)`
  }
  return `${expired ? "expired" : "expires"} at ${iso(login.expiresAt)}`
}

function previewNote(login: CachedLogin, now: number, who: LoginOwner): string | undefined {
  if (login.refreshRejected !== undefined) {
    return `The authorization server rejected the refresh token at ${iso(login.refreshRejected.at)}: the request would fail with LOGIN_REQUIRED. Run ${inTerminal(who)}.`
  }
  if (!isDue(recordOf(login), now, EXPIRY)) return undefined
  const expired = isExpired(now, login.expiresAt)
  const when = dueNote(login, now, expired)
  if (canRefresh(login, now)) {
    return `The cached access token ${when}; pulse would refresh it before sending.`
  }
  return expired
    ? `The cached access token ${when} and pulse cannot refresh it: the request would fail with LOGIN_REQUIRED. Run ${inTerminal(who)}.`
    : `The cached access token ${when} and pulse cannot refresh it.`
}

class OAuthProvider implements AuthProvider {
  readonly type = "oauth"
  readonly loginStatusCommand: string
  /** A bearer credential over the login's access token, renewed by the shared policy. */
  readonly credential: Credential = bearerCredential({
    renewable: true,
    token: () => this.token(),
    rejected: (sent) => this.rejected(sent),
  })
  private store: LoginStore | undefined
  private source: Promise<Opened> | undefined
  /** A 401 renewed the token, for the hint of the 401 that may follow. */
  private renewed = false

  constructor(
    private readonly config: OAuthConfig,
    private readonly deps: OAuthDeps,
    private readonly engine: Engine,
  ) {
    this.loginStatusCommand = statusCommand(config)
  }

  get principal(): Principal | undefined {
    const login = this.store?.current
    const user = login?.user ?? login?.subject ?? null
    return user === null
      ? undefined
      : { user, source: `OAuth login of ${owner(this.config.profile)}` }
  }

  /** The token client of a cached login: its endpoint and method, the settings' secret. */
  private client(login: CachedLogin): TokenClient {
    return {
      clientId: this.config.clientId,
      clientSecret: this.config.clientSecret,
      method: clientAuthOf(login),
      endpoint: { url: login.endpoints.token, source: endpointSource(this.config) },
      who: this.config,
    }
  }

  /** The cache read once; LOGIN_REQUIRED without a usable login, read again on the next call. */
  private async opened(): Promise<Opened> {
    const path = await cachePath(this.config, this.deps)
    const store = loginStore(path, this.config, this.deps)
    this.store = store
    const login = await store.load()
    const tokens = refreshingTokens({
      // Asked under the lock: the endpoint and method of the login read there, which another
      // terminal may have replaced meanwhile.
      endpoint: () => tokenEndpointOf(this.client(store.current ?? login)),
      key: path,
      store,
      platform: platformOf(this.deps),
      policy: EXPIRY,
      limits: limitsOf(this.deps),
      kept: (failure, record) => {
        this.kept(failure, record.expiresAt)
      },
    })
    return { store, tokens, login }
  }

  private opening(): Promise<Opened> {
    this.source ??= this.opened().catch((error: unknown) => {
      this.source = undefined
      throw error
    })
    return this.source
  }

  /** What the package threw, as the CLI words it; the store's own errors are the CLI's already. */
  private worded(error: unknown): unknown {
    const login = this.store?.current
    if (!(error instanceof TokenFailure) || login === undefined) return error
    if (error.kind === "expired" || error.recordedAt !== undefined) {
      return cannotRefresh(login, this.deps.now(), this.config)
    }
    return tokenError(error, "refresh", this.client(login), this.deps.timeoutMs)
  }

  /** --verbose shows the token request without an answer; say why the command goes on. */
  private kept(failure: unknown, expiresAt: number | undefined): void {
    const worded = this.worded(failure)
    const reason = worded instanceof Error ? worded.message : String(worded)
    const valid =
      expiresAt === undefined ? "whose expiry is unknown" : `valid until ${iso(expiresAt)}`
    this.deps.trace?.({
      type: "note",
      message: `Refreshing the access token failed (${reason}); using the cached one, ${valid}.`,
    })
  }

  private async token(): Promise<string | undefined> {
    const { tokens } = await this.opening()
    try {
      return await tokens.token()
    } catch (error) {
      throw this.worded(error)
    }
  }

  private async rejected(sent: string): Promise<boolean> {
    const { tokens } = await this.opening()
    try {
      const renewed = await tokens.rejected(sent)
      this.renewed ||= renewed
      return renewed
    } catch (error) {
      throw this.worded(error)
    }
  }

  async preview(): Promise<AuthPreview> {
    try {
      const opened = await this.opening()
      const login = opened.store.current ?? opened.login
      const note = previewNote(login, this.deps.now(), this.config)
      return note === undefined ? { headers: bearer(login) } : { headers: bearer(login), note }
    } catch (error) {
      if (!(error instanceof PulseCliError) || error.code !== "LOGIN_REQUIRED") throw error
      return {
        headers: {},
        note: `Not logged in with OAuth ${profileNote(this.config.profile)}; the request would fail with LOGIN_REQUIRED. Run ${inTerminal(this.config)}.`,
      }
    }
  }

  rejectedHint(status: number): string | undefined {
    const { config, renewed, engine } = this
    return rejectedHint({ config, login: this.store?.current, renewed, engine }, status)
  }
}

export function oauthAuth(
  config: OAuthConfig,
  deps: OAuthDeps,
  engine: Engine = "engine",
): AuthProvider {
  return new OAuthProvider(config, deps, engine)
}
