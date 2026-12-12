import {
  type AuthType,
  authTypeOf,
  DEFAULT_FLAVOR,
  type Dialect,
  DIALECT_AUTH_TYPES,
  describeProblem,
  dialectOf,
  FLAVORS,
  type Profile,
  type ProfileAuth,
} from "@miragon/pulse-profile"
import type { OAuthLogin, TargetAuth } from "./engine-target.js"
import type { ProfileSource } from "./profile-source.js"
import { TokenEndpoint } from "./token-endpoint.js"

export interface LoginFields {
  readonly identity?: string
  readonly secret: string
}

export interface Refused {
  readonly refused: string
}

const KINDS: Readonly<Partial<Record<AuthType, TargetAuth>>> = {
  none: { kind: "none" },
  basic: { kind: "basic" },
}

const CONNECTING: readonly AuthType[] = ["none", "basic", "clientCredentials"]
const SIGNING_IN: readonly AuthType[] = ["basic", "clientCredentials"]
const CLI_DIALECT: Dialect = FLAVORS[DEFAULT_FLAVOR]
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

  static signingInWith(dialect: Dialect): string {
    return EditorAuth.anyOf(SIGNING_IN.filter((type) => EditorAuth.takes(dialect, type)))
  }

  static authKeysWayOut(): string {
    const everywhere = CONNECTING.filter((type) =>
      EditorAuth.DIALECTS.every((dialect) => EditorAuth.takes(dialect, type)),
    )
    return `This client connects with auth.type ${EditorAuth.anyOf(everywhere)}: use one of them.`
  }

  static authTypeWayOut(profile: Profile, source: ProfileSource): string {
    const dialect = dialectOf(profile)
    if (authTypeOf(profile) !== "passthrough") {
      return EditorAuth.keepForTheCli(dialect)
    }
    const setType = `Set auth.type to ${EditorAuth.anyOf(EditorAuth.connectingIn(dialect))}`
    return source.isUserConfig()
      ? `${setType}.`
      : `${setType}, or keep this profile for the MCP server.`
  }

  static headersWayOut(profile: Profile, source: ProfileSource): string {
    return source.isUserConfig() && dialectOf(profile) === CLI_DIALECT
      ? "Keep this profile for the CLI, and add a profile without headers for this client."
      : "Remove headers from this profile, or use one without them."
  }

  static keepForTheCli(dialect: Dialect): string {
    const types = EditorAuth.anyOf(EditorAuth.connectingIn(dialect))
    return `Keep this profile for the CLI, and add a profile with auth.type ${types} for this client.`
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
}
