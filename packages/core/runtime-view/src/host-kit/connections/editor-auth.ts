import {
  type AuthType,
  authTypeOf,
  credentialsInClearText,
  type Dialect,
  DIALECT_AUTH_TYPES,
  describeProblem,
  dialectOf,
  FLAVORS,
  type Profile,
  type ProfileAuth,
} from "@miragon/pulse-profile"
import type { EngineTarget, OAuthLogin, TargetAuth } from "./engine-target.js"
import type { ProfileSource } from "./profile-source.js"
import { TargetHosts } from "./target-hosts.js"
import { TokenEndpoint } from "./token-endpoint.js"

export interface LoginFields {
  readonly identity?: string
  readonly secret: string
}

export interface Refused {
  readonly refused: string
}

export interface Unserved {
  readonly authType: boolean
  readonly headers: boolean
  readonly withUrlAndDefaultEngine: boolean
  readonly onlyOfItsFile: boolean
}

type Keeper = "CLI" | "MCP server"

interface Keeping {
  readonly onlyOfItsFile?: boolean
  readonly inClearText?: readonly string[]
}

const KINDS: Readonly<Partial<Record<AuthType, TargetAuth>>> = {
  none: { kind: "none" },
  basic: { kind: "basic" },
}

const CONNECTING: readonly AuthType[] = ["none", "basic", "clientCredentials"]
const SIGNING_IN: readonly AuthType[] = ["basic", "clientCredentials"]
const WITHOUT_A_SECRET: readonly AuthType[] = ["none"]
const SERVED_BY_THE_SERVER_ALONE: AuthType = "passthrough"
const OAUTH_URLS = ["issuer", "authorizationEndpoint", "tokenEndpoint"] as const
type OAuthUrls = Readonly<Partial<Record<(typeof OAUTH_URLS)[number], string>>>
const CLI: Keeper = "CLI"
const MCP_SERVER: Keeper = "MCP server"
const BASIC_LOGIN: LoginFields = { identity: "Username", secret: "Password" }
const CLIENT_LOGIN: LoginFields = { identity: "Client ID", secret: "Client secret" }
const SECRET_ONLY: LoginFields = { secret: "Client secret" }

export class EditorAuth {
  static readonly DIALECTS: readonly Dialect[] = [...new Set(Object.values(FLAVORS))]

  static readonly AUTH_TYPES: readonly AuthType[] = ["none", "basic", "oauth", "clientCredentials"]

  static of(profile: Profile): TargetAuth | Refused {
    const type = authTypeOf(profile)
    const auth = profile.auth ?? {}
    if (type === "clientCredentials") {
      return EditorAuth.clientCredentials(auth)
    }
    if (type === "oauth") {
      return { kind: "oauth2", login: EditorAuth.oauthLogin(auth) }
    }
    return (
      KINDS[type] ?? {
        refused: describeProblem({ code: "auth-type-not-served", key: "auth.type" }),
      }
    )
  }

  static loginOf(auth: TargetAuth): LoginFields | undefined {
    if (auth.kind === "basic") {
      return BASIC_LOGIN
    }
    if (auth.kind !== "clientCredentials") {
      return undefined
    }
    return auth.clientId === undefined ? CLIENT_LOGIN : SECRET_ONLY
  }

  static authKeysWayOut(): string {
    const everywhere = CONNECTING.filter((type) =>
      EditorAuth.DIALECTS.every((dialect) => EditorAuth.takes(dialect, type)),
    )
    const plain = EditorAuth.anyOf(WITHOUT_A_SECRET)
    return `This client connects with auth.type ${EditorAuth.anyOf(everywhere)}, and with ${plain} alone over plain http beyond this machine: use one of them.`
  }

  static unservedWayOut(profile: Profile, source: ProfileSource, unserved: Unserved): string {
    const types = EditorAuth.connectingTo(profile.url, dialectOf(profile))
    const keeper = EditorAuth.keeperOf(profile, source, unserved)
    if (keeper === undefined) {
      return unserved.headers
        ? `Remove headers and set auth.type to ${types}.`
        : `Set auth.type to ${types}.`
    }
    const wants = [
      ...(unserved.headers ? ["without headers"] : []),
      ...(unserved.authType ? [`with auth.type ${types}`] : []),
    ]
    return EditorAuth.keepFor(keeper, wants.join(" and "), {
      onlyOfItsFile: unserved.onlyOfItsFile,
      inClearText: EditorAuth.oauthUrlsInClearText(authTypeOf(profile), profile.auth ?? {}),
    })
  }

  static keepForTheCli(target: EngineTarget, login: OAuthLogin): string {
    const types = EditorAuth.connectingTo(target.endpoint, target.engine)
    return EditorAuth.keepFor(CLI, `with auth.type ${types}`, {
      onlyOfItsFile: target.onlyOfItsFile === true,
      inClearText: EditorAuth.oauthUrlsInClearText("oauth", login),
    })
  }

  static publicClientWayOut(endpoint: string, login: OAuthLogin): string {
    const wants = TargetHosts.inClearText(endpoint)
      ? `with auth.type ${EditorAuth.anyOf(WITHOUT_A_SECRET)}`
      : "without the client secret"
    return EditorAuth.keepFor(CLI, wants, {
      inClearText: EditorAuth.oauthUrlsInClearText("oauth", login),
    })
  }

  static addLoginWayOut(target: EngineTarget, files: string): string {
    const https = TargetHosts.inClearText(target.endpoint) ? "an https url and " : ""
    return `Add a profile with ${https}auth.type ${EditorAuth.signingInWith(target.engine)} to ${files}.`
  }

  static setLoginWayOut(target: EngineTarget, file: string): string {
    const https = TargetHosts.inClearText(target.endpoint)
      ? "its url to an https endpoint and "
      : ""
    return `Set ${https}its auth.type to ${EditorAuth.signingInWith(target.engine)} in ${file}.`
  }

  static sendsLoginInClearText(profile: Profile): boolean {
    return credentialsInClearText(profile.url ?? "", authTypeOf(profile))
  }

  private static clientCredentials(auth: ProfileAuth): TargetAuth | Refused {
    const endpoint = TokenEndpoint.read(auth.tokenEndpoint ?? "")
    if ("refused" in endpoint) {
      return endpoint
    }
    const { clientId, audience, scopes } = auth
    return {
      kind: "clientCredentials",
      tokenEndpoint: endpoint.url,
      ...(clientId === undefined ? {} : { clientId }),
      ...(audience === undefined ? {} : { audience }),
      ...(scopes === undefined ? {} : { scopes }),
    }
  }

  private static oauthLogin(auth: ProfileAuth): OAuthLogin {
    const { issuer, authorizationEndpoint, tokenEndpoint, clientId } = auth
    const { scopes, audience, redirectPort, clientSecret, clientSecretEnv } = auth
    const set = { issuer, authorizationEndpoint, tokenEndpoint, clientId, audience, redirectPort }
    return {
      ...(Object.fromEntries(
        Object.entries(set).filter(([, value]) => value !== undefined),
      ) as Partial<OAuthLogin>),
      ...(scopes === undefined ? {} : { scopes }),
      namesClientSecret: clientSecret !== undefined || clientSecretEnv !== undefined,
    }
  }

  private static signingInWith(dialect: Dialect): string {
    return EditorAuth.anyOf(SIGNING_IN.filter((type) => EditorAuth.takes(dialect, type)))
  }

  private static oauthUrlsInClearText(type: AuthType, urls: OAuthUrls): string[] {
    return OAUTH_URLS.filter((key) => credentialsInClearText(urls[key] ?? "", type)).map(
      (key) => `auth.${key}`,
    )
  }

  private static connectingTo(url: string | undefined, dialect: Dialect): string {
    const inClearText = url !== undefined && TargetHosts.inClearText(url)
    return EditorAuth.anyOf(inClearText ? WITHOUT_A_SECRET : EditorAuth.connectingIn(dialect))
  }

  private static connectingIn(dialect: Dialect): AuthType[] {
    return CONNECTING.filter((type) => EditorAuth.takes(dialect, type))
  }

  private static takes(dialect: Dialect, type: AuthType): boolean {
    const types: readonly AuthType[] = DIALECT_AUTH_TYPES[dialect]
    return types.includes(type)
  }

  private static anyOf(types: readonly string[]): string {
    return new Intl.ListFormat("en", { type: "disjunction" }).format(types)
  }

  private static keeperOf(
    profile: Profile,
    source: ProfileSource,
    unserved: Unserved,
  ): Keeper | undefined {
    if (authTypeOf(profile) !== SERVED_BY_THE_SERVER_ALONE) {
      return CLI
    }
    const served = unserved.withUrlAndDefaultEngine && !unserved.headers && !source.isUserConfig()
    return served ? MCP_SERVER : undefined
  }

  private static keepFor(keeper: Keeper, wants: string, keeping: Keeping): string {
    const { onlyOfItsFile = false, inClearText = [] } = keeping
    const keep =
      inClearText.length === 0
        ? "Keep"
        : `Use https in ${new Intl.ListFormat("en").format(inClearText)}, keep`
    const naming = onlyOfItsFile ? ", name it in defaultProfile," : ","
    return `${keep} this profile for the ${keeper}${naming} and add a profile ${wants} for this client.`
  }
}
