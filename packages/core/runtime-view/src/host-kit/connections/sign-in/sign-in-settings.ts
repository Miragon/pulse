import { oauthUrlProblem, type OAuthUrlProblem } from "@miragon/pulse-http/oauth"
import { isLoopbackHost } from "@miragon/pulse-profile"
import { EditorAuth, type Refused } from "../editor-auth.js"
import type { OAuthLogin } from "../engine-target.js"

export interface SignInLogin {
  readonly clientId: string
  readonly issuer?: string
  readonly authorizationEndpoint?: string
  readonly tokenEndpoint?: string
  readonly scopes: readonly string[]
  readonly audience?: string
  readonly redirectPort: number
  readonly identity: string
}

type UrlKey = "issuer" | "authorizationEndpoint" | "tokenEndpoint"

const DEFAULT_SCOPES: readonly string[] = ["openid", "offline_access"]
const ANY_FREE_PORT = 0
const URL_KEYS: readonly UrlKey[] = ["issuer", "authorizationEndpoint", "tokenEndpoint"]
const URL_PROBLEMS: Readonly<Record<OAuthUrlProblem, string>> = {
  "not-a-url": "is no URL",
  credentials: "must not contain credentials",
  insecure: "must start with https:// beyond this machine",
  fragment: "must not contain a fragment",
}

export class SignInSettings {
  static of(name: string, login: OAuthLogin, endpoint: string): SignInLogin | Refused {
    const refused = SignInSettings.refusalOf(name, login, endpoint)
    if (refused !== undefined) {
      return { refused }
    }
    const { clientId = "", issuer, authorizationEndpoint, tokenEndpoint, audience } = login
    const scopes = login.scopes ?? DEFAULT_SCOPES
    const where = issuer === undefined ? { authorizationEndpoint, tokenEndpoint } : { issuer }
    return {
      clientId,
      ...SignInSettings.trimmed(where),
      scopes,
      ...(audience === undefined ? {} : { audience }),
      redirectPort: login.redirectPort ?? ANY_FREE_PORT,
      identity: JSON.stringify([where, clientId, [...scopes].sort(), audience ?? null]),
    }
  }

  private static refusalOf(name: string, login: OAuthLogin, endpoint: string): string | undefined {
    if (login.namesClientSecret) {
      return `Profile "${name}" names a client secret, and Pulse signs in as a public client with PKCE alone. ${EditorAuth.publicClientWayOut(endpoint, login)}`
    }
    if (login.clientId === undefined) {
      return `Profile "${name}" names no auth.clientId, the client Pulse signs you in as.`
    }
    if (login.issuer === undefined && login.authorizationEndpoint === undefined) {
      return `Profile "${name}" names neither auth.issuer nor auth.authorizationEndpoint and auth.tokenEndpoint, where Pulse signs you in.`
    }
    return SignInSettings.urlRefusal(name, login)
  }

  private static urlRefusal(name: string, login: OAuthLogin): string | undefined {
    for (const key of URL_KEYS) {
      const url = login[key]
      const problem = url === undefined ? undefined : oauthUrlProblem(url, isLoopbackHost)
      if (problem !== undefined) {
        return `auth.${key} of profile "${name}" ${URL_PROBLEMS[problem]}.`
      }
    }
    return undefined
  }

  private static trimmed(
    where: Partial<Record<UrlKey, string | undefined>>,
  ): Partial<Record<UrlKey, string>> {
    return Object.fromEntries(
      Object.entries(where).flatMap(([key, url]) => (url === undefined ? [] : [[key, url.trim()]])),
    )
  }
}
