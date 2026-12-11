/**
 * `pulse auth status|logout` with the client credentials grant of a Camunda 8 cluster or an engine
 * of the Camunda 7 REST API. `auth
 * status` shows the client's file without network access: the client, the token's receipt and
 * expiry (never the token) and the hold of a failed token request, then fails as the next run
 * would while that hold lasts, by the one rule of a run (`heldRun`): a run that still sends the
 * stored token exits 0. `auth logout` removes the file, its token and its hold, so the next run
 * asks the token endpoint at once; the token stays valid at the engine until it expires. `auth
 * login` stays a person's login: a client needs no person.
 */

import { clientTokenError } from "../../auth/oauth/client-errors.js"
import {
  clientTokenPath,
  heldRun,
  readClientFile,
  removeClientFile,
  validToken,
  withLifetime,
} from "../../auth/oauth/client-store.js"
import { iso } from "../../auth/oauth/errors.js"
import type { OAuthDeps } from "../../auth/oauth/types.js"
import { configError } from "../../config/config-error.js"
import { CLIENT_CREDENTIALS_SETUP } from "../../config/resolve-client-credentials.js"
import { type ClientCredentialsConfig, ENV, type ResolvedConfig } from "../../config/types.js"
import type { PulseCliError } from "../../errors.js"
import type { LogoutView } from "./auth-view.js"

export interface ClientStatusView {
  readonly type: "clientCredentials"
  readonly profile: string | null
  readonly tokenEndpoint: string
  readonly clientId: string
  readonly audience: string | null
  readonly scopes: readonly string[]
  /** When the stored token arrived; null without one. */
  readonly receivedAt: string | null
  /** When it expires (300 s after its receipt when its answer named none); null without one. */
  readonly expiresAt: string | null
  /**
   * A stored token that has not expired, which a run sends unless a refusal holds its token
   * request (from 30 s before its expiry a run asks for a new one first).
   */
  readonly valid: boolean
  /** Until when a failed token request holds every run of the client; null without a hold. */
  readonly heldUntil: string | null
  /** Absolute path of the client's file. */
  readonly tokenCache: string
}

/** The view of `auth status`, and the error the next run would fail with while a hold lasts. */
export async function clientStatus(
  config: ClientCredentialsConfig,
  deps: OAuthDeps,
): Promise<{ readonly view: ClientStatusView; readonly held?: PulseCliError | undefined }> {
  const tokenCache = await clientTokenPath(config, deps)
  const file = await readClientFile(tokenCache, deps)
  const { token } = file
  const now = deps.now()
  const held = heldRun(file, now)
  const expiresAt = token === undefined ? undefined : withLifetime(token).expiresAt
  const view: ClientStatusView = {
    type: "clientCredentials",
    profile: config.profile ?? null,
    tokenEndpoint: config.tokenEndpoint,
    clientId: config.clientId,
    audience: config.audience ?? null,
    scopes: config.scopes,
    receivedAt: token === undefined ? null : iso(token.receivedAt),
    expiresAt: expiresAt === undefined ? null : iso(expiresAt),
    valid: validToken(token, now) !== undefined,
    heldUntil: held === undefined ? null : iso(held.until),
    tokenCache,
  }
  return held === undefined || held.kept !== undefined
    ? { view }
    : { view, held: clientTokenError(held.failure, config, deps) }
}

/** `auth logout` of a client: its file goes, with its token and its hold. */
export async function logoutClient(
  config: ClientCredentialsConfig,
  deps: OAuthDeps,
): Promise<LogoutView> {
  const tokenCache = await clientTokenPath(config, deps)
  const removed = await removeClientFile(tokenCache, deps)
  return { profile: config.profile ?? null, tokenCache, removed, revoked: null }
}

/** `auth status` on a cluster whose configuration signs in with neither a client nor a token. */
export function clusterStatusError(config: ResolvedConfig): PulseCliError {
  const owner = config.profile === undefined ? "the configuration" : `profile "${config.profile}"`
  return configError(
    `pulse auth status needs client credentials or a bearer token on a Camunda 8 cluster, but ${owner} uses ${config.auth.type}`,
    `Configure client credentials with ${CLIENT_CREDENTIALS_SETUP}, or set ${ENV.auth}=bearer with ${ENV.token}.`,
  )
}
