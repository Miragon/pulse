import type { AccessTokens } from "@miragon/pulse-runtime-view/ports"

export const SIGN_IN_TOKEN_ENDPOINT = "https://login.test/realms/ops/protocol/openid-connect/token"
export const SIGNED_IN_HINT =
  "The cluster refused the token of your sign-in. Check that the cluster accepts the tokens of the profile's issuer and audience, then sign in again with Set credentials. On Camunda 8 SaaS, Pulse signs in with client credentials only."
export const SIGN_IN_AGAIN = "Sign in again with Set credentials."

export interface SignInFailures {
  readonly token?: Error
  readonly renewal?: Error
}

export class SignedInTokens implements AccessTokens {
  readonly renewable = true
  readonly rejections: string[] = []

  constructor(
    private readonly tokens: string[],
    private readonly failures: SignInFailures = {},
  ) {}

  token(): Promise<string | undefined> {
    return this.failures.token === undefined
      ? Promise.resolve(this.tokens[0])
      : Promise.reject(this.failures.token)
  }

  rejected(sent: string): Promise<boolean> {
    this.rejections.push(sent)
    if (this.failures.renewal !== undefined) {
      return Promise.reject(this.failures.renewal)
    }
    const renewed = this.tokens.length > 1
    if (renewed) {
      this.tokens.shift()
    }
    return Promise.resolve(renewed)
  }
}
