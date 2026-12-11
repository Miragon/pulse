import {
  discover,
  type MetadataProblem,
  serverMetadata,
  type TokenLimits,
} from "@miragon/pulse-http/oauth"
import type { Platform } from "@miragon/pulse-http"
import { isLoopbackHost, reachesThisMachine } from "@miragon/pulse-profile"
import type { SignInLogin } from "./sign-in-settings.js"

export interface SignInServerEndpoints {
  readonly issuer?: string
  readonly authorizationEndpoint: string
  readonly tokenEndpoint: string
  readonly revocationEndpoint?: string
  readonly issParameterRequired: boolean
}

type Endpoints = SignInServerEndpoints | { readonly refused: string }

const NEEDS = { confidential: false, isLoopback: isLoopbackHost, reachesThisMachine }

const PROBLEMS: Readonly<Record<MetadataProblem["problem"], string>> = {
  "no-issuer": "names no issuer",
  "other-issuer": "names another issuer than the profile's auth.issuer",
  "no-endpoint": "names no authorization or token endpoint",
  "endpoint-url": "names an endpoint without https beyond this machine",
  "endpoint-loopback": "names an endpoint on this machine, though the issuer is elsewhere",
  "no-pkce": "offers no PKCE with S256, which Pulse signs in with",
  "client-auth": "offers no way for this client to authenticate",
}

export class SignInServer {
  static async of(login: SignInLogin, platform: Platform, limits: TokenLimits): Promise<Endpoints> {
    const { issuer, authorizationEndpoint, tokenEndpoint } = login
    if (issuer === undefined) {
      return {
        authorizationEndpoint: authorizationEndpoint ?? "",
        tokenEndpoint: tokenEndpoint ?? "",
        issParameterRequired: false,
      }
    }
    return SignInServer.discovered(issuer, platform, limits)
  }

  private static async discovered(
    issuer: string,
    platform: Platform,
    limits: TokenLimits,
  ): Promise<Endpoints> {
    const answer = (await discover(issuer, platform, limits)).at(-1)
    if (answer?.status !== 200 || answer.json === undefined) {
      return {
        refused: `${issuer} serves no OpenID Connect or OAuth discovery document (HTTP ${String(answer?.status ?? 0)}): check auth.issuer.`,
      }
    }
    const metadata = serverMetadata(answer.json, issuer, NEEDS)
    if ("problem" in metadata) {
      return { refused: `The discovery document of ${issuer} ${PROBLEMS[metadata.problem]}.` }
    }
    const { revocationEndpoint } = metadata
    return {
      issuer,
      authorizationEndpoint: metadata.authorizationEndpoint,
      tokenEndpoint: metadata.tokenEndpoint,
      ...(revocationEndpoint === undefined ? {} : { revocationEndpoint }),
      issParameterRequired: metadata.issParameterRequired,
    }
  }
}
