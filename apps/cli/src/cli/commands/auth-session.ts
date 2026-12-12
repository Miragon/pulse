/**
 * The session of `pulse auth login|status` and the auth type these commands need: OAuth for login (CONFIG `needs OAuth, but profile "p" uses basic` otherwise, with
 * how to switch stored or exported OAuth settings on), OAuth, client credentials or a bearer token
 * for status, on an engine of either dialect, and no login or logout for a bearer token from
 * elsewhere (USAGE). `auth` commands have no `--auth` option, so hints never suggest one.
 */

import type { Command } from "commander"
import { configError } from "../../config/config-error.js"
import { noProfileAdvice, withoutTheUrl } from "../../config/no-profile.js"
import type { Env } from "../../config/pick.js"
import { selectedAuth } from "../../config/resolve-auth.js"
import { unusedToken, unusedTokenNote } from "../../config/resolve-bearer.js"
import { CLIENT_CREDENTIALS_SETUP } from "../../config/resolve-client-credentials.js"
import { oauthEnvVariable } from "../../config/resolve-oauth.js"
import { selectProfile } from "../../config/resolve.js"
import { ENV, type OAuthConfig, type ResolvedConfig, type Source } from "../../config/types.js"
import type { CliContext } from "../context.js"
import { configFlags, type GlobalOptions, readGlobals } from "../globals.js"
import { loadConfig } from "../config-files.js"
import { openSession, type Session } from "../session.js"
import { profileToSet } from "../../util.js"
import { bearerNotManaged } from "./auth-bearer.js"

/**
 * Why a configuration does not use OAuth: its type, where that came from, the `off` reason, and
 * the note on a token (PULSE_CLI_TOKEN) the type does not use (`unusedTokenNote`).
 */
export interface NotOAuth {
  readonly profile: string | undefined
  readonly type: string
  readonly source: Source
  readonly off?: string | undefined
  readonly unused?: string | undefined
  /**
   * Why no profile applies (a URL without `--profile`): a profile's OAuth would not help, and how
   * to leave that URL out for one (`withoutTheUrl`).
   */
  readonly noProfile?: { readonly reason: string; readonly withoutUrl: string } | undefined
}

/** Why no profile applies, and how to leave out the URL that selects none (its source `url`). */
function noProfileOf(reason: string | undefined, url: Source, env: Env): NotOAuth["noProfile"] {
  if (reason === undefined) return undefined
  return { reason, withoutUrl: withoutTheUrl(url === "flag" ? "--url" : ENV.url, env) }
}

export function notOAuthOf(config: ResolvedConfig, env: Env): NotOAuth {
  const { auth, unusedToken, sources } = config
  const off = auth.type === "none" ? auth.off : undefined
  const unused = unusedToken === undefined ? undefined : unusedTokenNote(unusedToken, true)
  const noProfile = noProfileOf(config.noProfile, sources.url, env)
  return { profile: config.profile, type: auth.type, source: sources.auth, off, unused, noProfile }
}

/**
 * How to configure OAuth: a profile, or, when a URL selects no profile, a profile with OAuth passed
 * with `--profile` once that URL is left out (the command that sets one up) or the environment's
 * OAuth.
 */
function configureHint(state: NotOAuth): string {
  const configure = `pulse config set ${profileToSet(state.profile)} --auth oauth --oauth-issuer <url> --oauth-client-id <id>`
  const { noProfile } = state
  return noProfile === undefined
    ? `Configure it: ${configure}`
    : `${noProfile.reason}: ${noProfile.withoutUrl}, then pass --profile <profile>, a profile with OAuth (${configure} sets one up), or set ${ENV.auth}=oauth with ${ENV.oauthIssuer} and ${ENV.oauthClientId}`
}

/**
 * The hint when OAuth is not selected: why stored or exported OAuth settings are not used (the
 * `off` reason of resolution) and how to switch them on, else how to configure OAuth. `auth`
 * commands have no `--auth` option, so the hint never suggests one.
 */
function notOAuthHint(state: NotOAuth, env: Env): string {
  const profile = profileToSet(state.profile)
  const variable = oauthEnvVariable(env)
  const off = state.off?.includes("OAuth") === true ? state.off : undefined
  if (off === undefined) return configureHint(state)
  switch (state.source) {
    case "profile":
      return `${off}. Switch it on: pulse config set ${profile} --auth oauth`
    case "env":
      return `${off}. Switch it on: ${ENV.auth}=oauth`
    default:
      // PULSE_CLI_OAUTH_* values without any auth type
      return `OAuth settings are set (from ${variable ?? "PULSE_CLI_OAUTH_*"}), but no auth type selects OAuth. Switch it on: ${ENV.auth}=oauth`
  }
}

/**
 * The hint of `auth status`, which also shows client credentials and bearer tokens: a token that
 * is set but not used, stored bearer settings switched off by type none, else the OAuth hint plus
 * how to set up client credentials and how to check a bearer token.
 */
function statusHint(state: NotOAuth, env: Env): string {
  if (state.unused !== undefined) return state.unused
  if (state.off?.startsWith("Bearer auth") === true) {
    const on =
      state.source === "profile"
        ? `pulse config set ${profileToSet(state.profile)} --auth bearer`
        : `${ENV.auth}=bearer`
    return `${state.off}. Switch it on: ${on}`
  }
  const hint = notOAuthHint(state, env)
  // switched-off OAuth settings: switching them on is the answer
  if (state.off?.includes("OAuth") === true) return hint
  return `${hint}. For client credentials: ${CLIENT_CREDENTIALS_SETUP}. For a bearer token from elsewhere: ${ENV.auth}=bearer with ${ENV.token} or --auth-token-stdin.`
}

export function notOAuth(command: string, state: NotOAuth, env: Env) {
  const owner = state.profile === undefined ? "the configuration" : `profile "${state.profile}"`
  if (command === "status") {
    return configError(
      `pulse auth status needs OAuth, client credentials or a bearer token, but ${owner} uses ${state.type}`,
      statusHint(state, env),
    )
  }
  return configError(
    `pulse auth ${command} needs OAuth, but ${owner} uses ${state.type}`,
    notOAuthHint(state, env),
  )
}

/**
 * CONFIG `needs OAuth, but profile "p" uses basic` when the selected profile uses Basic auth
 * (USAGE for `auth login` with a bearer token), decided without resolving its credentials: a
 * Basic profile whose password variable is not set must not ask for that password when the user
 * wants to log in with OAuth. An exported PULSE_CLI_TOKEN is mentioned (`auth status` checks it).
 */
async function otherTypeInstead(context: CliContext, globals: GlobalOptions, command: string) {
  const { runtime } = context
  const { env } = runtime
  try {
    const { config } = await loadConfig(runtime, globals.config)
    const flags = configFlags(globals)
    const selected = selectProfile(flags, env, config)
    const auth = selectedAuth(flags, env, selected)
    const profile = selected.name
    if (auth?.type === "bearer" && command === "login") {
      return bearerNotManaged(command, { profile, source: auth.source, env, token: auth.token })
    }
    if (auth?.type !== "basic") return undefined
    const unused = unusedToken({ flags, env, selected }, "basic", auth.label)
    const note = unused === undefined ? undefined : unusedTokenNote(unused, true)
    const noProfile = noProfileAdvice(flags, env, config)
    const state = { profile, type: "basic", source: auth.source, unused: note, noProfile }
    return notOAuth(command, state, env)
  } catch {
    return undefined
  }
}

/**
 * The session of `auth login|status`. A piped token (`auth status --auth-token-stdin`) keeps the
 * error of its own resolution: the user asked about the token, not about OAuth.
 */
export async function authSession(command: Command, context: CliContext, name: string) {
  const globals = readGlobals(command)
  try {
    return await openSession(context, globals, { authCommand: true })
  } catch (error) {
    if (globals.authTokenStdin) throw error
    throw (await otherTypeInstead(context, globals, name)) ?? error
  }
}

/** The OAuth settings of the session; other auth types do not log in. */
export function oauthOf(session: Session, name: string, env: Env): OAuthConfig {
  const { auth, profile, sources } = session.config
  if (auth.type === "bearer") {
    const token = { origin: auth.origin, command: auth.command !== undefined }
    throw bearerNotManaged(name, { profile, source: sources.auth, env, token })
  }
  if (auth.type !== "oauth") throw notOAuth(name, notOAuthOf(session.config, env), env)
  return auth
}
