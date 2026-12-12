/**
 * The auth of a run that sends no credentials, and why when that may surprise: an explicit none
 * switching stored settings off, a password without a username, or OAuth variables no type
 * selects, which Camunda 7 takes for a login and a cluster for client credentials, never a
 * login's. resolve-auth.ts selects the type; this module words what none leaves unused. Messages
 * never show a value.
 */

import type { Dialect } from "@miragon/pulse-profile"
import { hasBearerKeys } from "./bearer.js"
import { hasOAuthKeys } from "./oauth.js"
import type { Env } from "./pick.js"
import { type BearerContext, givenToken } from "./resolve-bearer.js"
import { isLoginVariable } from "./resolve-client-credentials.js"
import { oauthEnvVariable } from "./resolve-oauth.js"
import { ENV, type NoAuthConfig, type SelectedProfile } from "./types.js"

interface NoneContext extends BearerContext {
  readonly env: Env
  readonly selected: SelectedProfile
  /** The dialect of the engine the run reads; Camunda 7's REST API without one. */
  readonly dialect?: Dialect
}

/** A password value: blank counts as unset. */
function present(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === "" ? undefined : value
}

/** Where a password is set that nothing uses (no username, no type); never reads a variable. */
function unusedPassword({ env, selected }: NoneContext): string | undefined {
  if (present(env[ENV.password]) !== undefined) return `from ${ENV.password}`
  if (selected.profile === undefined) return undefined
  const { name, profile } = selected
  if (profile.auth?.passwordEnv !== undefined) return `auth.passwordEnv of profile "${name}"`
  return profile.auth?.password === undefined ? undefined : `auth.password of profile "${name}"`
}

/** Why nothing is sent although settings exist: an unused password, or OAuth variables. */
function unusedSettings(context: NoneContext): string | undefined {
  const password = unusedPassword(context)
  if (password !== undefined) return `a password is set (${password}), but no username`
  const variable = oauthEnvVariable(context.env)
  if (variable === undefined) return undefined
  const set = `OAuth settings are set (from ${variable})`
  if (context.dialect !== "c8" && isLoginVariable(variable)) {
    return `${set}, but no auth type selects OAuth; set ${ENV.auth}=oauth or --auth oauth`
  }
  if (context.dialect !== "c8") {
    return `${set}, but no auth type selects OAuth or client credentials; set ${ENV.auth}=oauth or ${ENV.auth}=clientCredentials, or --auth with one of them`
  }
  return isLoginVariable(variable)
    ? `${set}, but a Camunda 8 cluster takes no OAuth login`
    : `${set}, but no auth type selects client credentials; set ${ENV.auth}=clientCredentials or --auth clientCredentials`
}

/**
 * What an explicit none switches off: stored client credentials or OAuth settings, a bearer
 * token, else Basic auth.
 */
function offFamily(context: NoneContext): string {
  const auth = context.selected.profile?.auth
  if (auth?.type === "clientCredentials") return "Client credentials"
  if (hasOAuthKeys(auth)) return "OAuth"
  return hasBearerKeys(auth) || givenToken(context) !== undefined ? "Bearer auth" : "Basic auth"
}

/**
 * No credentials, and why when that may surprise: an explicit none, selected by `selectedBy`
 * (switching off the settings of the profile, else Basic auth), an unused password or OAuth
 * values in the env.
 */
export function withoutAuth(selectedBy: string | undefined, context: NoneContext): NoAuthConfig {
  if (selectedBy !== undefined) {
    return { type: "none", off: `${offFamily(context)} is switched off by ${selectedBy}` }
  }
  const off = unusedSettings(context)
  return off === undefined ? { type: "none" } : { type: "none", off }
}
