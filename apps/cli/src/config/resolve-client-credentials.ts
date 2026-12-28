/**
 * Resolves the client credentials grant of a Camunda 8 cluster or of an engine of the Camunda 7
 * REST API that accepts only bearer tokens (#929). Each value comes from its
 * PULSE_CLI_OAUTH_* variable before the profile: the token endpoint (https, or http on a loopback
 * host), the client id, the client secret (PULSE_CLI_OAUTH_CLIENT_SECRET > the variable named by
 * auth.clientSecretEnv > auth.clientSecret), the audience and the scopes (none unless set). The
 * endpoint, the client and its secret are required. A login's settings in the environment (the
 * issuer, the authorization endpoint, the callback port) and `--auth-password-stdin` fail, never
 * ignored; the profile format refuses a login's in a profile. Pure; messages never show a secret.
 */

import { compact } from "../util.js"
import { refuseStdinPassword } from "./auth.js"
import { configError } from "./config-error.js"
import { validateClientId, validateOAuthUrl, validateScopes } from "./oauth.js"
import { nonEmpty } from "./pick.js"
import {
  type Found,
  fromEnvOrProfile,
  type OAuthContext,
  pickScopes,
  validAudience,
  validSecret,
} from "./resolve-oauth.js"
import { type ClientCredentialsConfig, ENV, type SelectedProfile } from "./types.js"

/** The variables of a person's login, which the client credentials grant never reads. */
const LOGIN_VARIABLES: readonly string[] = [
  ENV.oauthIssuer,
  ENV.oauthAuthorizationEndpoint,
  ENV.oauthRedirectPort,
]

/** Whether `variable` is one of a person's login, which the grant never reads. */
export const isLoginVariable = (variable: string): boolean => LOGIN_VARIABLES.includes(variable)

/** What the grant needs, how a message names it and where it is looked up. */
const REQUIRED = [
  ["token endpoint", ENV.oauthTokenEndpoint, "auth.tokenEndpoint"],
  ["client id", ENV.oauthClientId, "auth.clientId"],
  ["client secret", ENV.oauthClientSecret, "auth.clientSecretEnv or auth.clientSecret"],
] as const

export const CLIENT_CREDENTIALS_SETUP =
  "`pulse config set <profile> --auth clientCredentials --oauth-token-endpoint <url> --oauth-client-id <id> --oauth-client-secret-env <VAR>`"

/** A login's variable set beside the grant: CONFIG, it would be ignored. */
function refuseLoginVariables(context: OAuthContext, selectedBy: string): void {
  const variable = LOGIN_VARIABLES.find((name) => nonEmpty(context.env[name]) !== undefined)
  if (variable === undefined) return
  throw configError(
    `Client credentials take no ${variable}, which a person's login reads (client credentials are selected by ${selectedBy})`,
    `Unset ${variable}: the grant asks the token endpoint of ${ENV.oauthTokenEndpoint} or the profile's auth.tokenEndpoint.`,
  )
}

function lookedUp(missing: readonly (typeof REQUIRED)[number][], selected: SelectedProfile) {
  return missing
    .map(([what, variable, keys]) => {
      const profile =
        selected.profile === undefined
          ? "a profile (none is selected)"
          : `the ${keys} of profile "${selected.name}"`
      return `the ${what} in ${variable} and ${profile}`
    })
    .join("; ")
}

function missingError(
  found: readonly (Found<string> | undefined)[],
  selectedBy: string,
  context: OAuthContext,
) {
  const missing = REQUIRED.filter((_, index) => found[index] === undefined)
  const values = missing.map(([what]) => `the ${what}`).join(" and ")
  return configError(
    `Client credentials are selected but ${values} ${missing.length > 1 ? "are" : "is"} missing`,
    `Client credentials were selected by ${selectedBy}. Looked up ${lookedUp(missing, context.selected)}. Store them with ${CLIENT_CREDENTIALS_SETUP}, or set the PULSE_CLI_OAUTH_* variables; --auth none switches them off.`,
  )
}

/** The resolved grant; `selectedBy` names what selected it (`--auth clientCredentials`). */
export function resolveClientCredentials(
  context: OAuthContext,
  selectedBy: string,
): ClientCredentialsConfig {
  refuseStdinPassword(
    context.flags,
    `the client credentials grant is selected by ${selectedBy}`,
    `the grant sends the client's secret (${ENV.oauthClientSecret} or the profile's), no password.`,
  )
  refuseLoginVariables(context, selectedBy)
  const endpoint = fromEnvOrProfile(context, ENV.oauthTokenEndpoint, "tokenEndpoint")
  const clientId = fromEnvOrProfile(context, ENV.oauthClientId, "clientId")
  const secret = validSecret(context)
  if (endpoint === undefined || clientId === undefined || secret === undefined) {
    throw missingError([endpoint, clientId, secret], selectedBy, context)
  }
  const audience = validAudience(context)
  const scopes = pickScopes(context, [])
  return {
    type: "clientCredentials",
    tokenEndpoint: validateOAuthUrl(endpoint.value, "token endpoint", endpoint.label),
    clientId: validateClientId(clientId.value, clientId.label),
    clientSecret: secret.value,
    scopes: validateScopes(scopes.value, scopes.label),
    ...compact({ audience: audience?.value, profile: context.selected.name }),
    sources: {
      tokenEndpoint: endpoint.source,
      clientId: clientId.source,
      clientSecret: secret.source,
      scopes: scopes.source,
      ...compact({ audience: audience?.source }),
    },
  }
}
