import type { Platform } from "@miragon/pulse-http"
import {
  authorizationUrl,
  createPkce,
  jwtClaims,
  requestToken,
  type TokenRecord,
} from "@miragon/pulse-http/oauth"
import type { EngineTarget } from "../engine-target.js"
import { TargetHosts } from "../target-hosts.js"
import { TargetPolicy } from "../target-policy.js"
import { type CallbackOutcome, LoopbackCallback } from "./loopback-callback.js"
import type { SignInEntries } from "./sign-in-entries.js"
import { SignInServer, type SignInServerEndpoints } from "./sign-in-server.js"
import { type SignInLogin, SignInSettings } from "./sign-in-settings.js"
import { SignInWords } from "./sign-in-words.js"

export interface SignInBrowser {
  open(url: string): Promise<boolean>
}

export type SignInOutcome =
  { readonly signedIn: string } | { readonly failed: string } | { readonly cancelled: true }

interface Attempt {
  readonly target: EngineTarget
  readonly login: SignInLogin
  readonly server: SignInServerEndpoints
  readonly signal: AbortSignal
}

const WAIT_MS = 300_000
const LIMITS = { timeoutMs: 30_000 }
const NOT_OPENED = "Pulse could not open your browser at the login page."
const TOO_LATE =
  "Pulse waited five minutes for the sign-in in your browser and stopped. Sign in again."

export class EngineSignIn {
  constructor(
    private readonly entries: SignInEntries,
    private readonly platform: Platform,
    private readonly browser: SignInBrowser,
  ) {}

  async signIn(target: EngineTarget, signal: AbortSignal): Promise<SignInOutcome> {
    if (target.auth.kind !== "oauth2") {
      return { failed: `${target.name} signs in with no login of a person.` }
    }
    const clearText = TargetPolicy.tokensInClearText(target)
    if (clearText !== undefined) {
      return { failed: clearText }
    }
    const login = SignInSettings.of(target.name, target.auth.login, target.endpoint)
    if ("refused" in login) {
      return { failed: login.refused }
    }
    const where = login.issuer ?? login.tokenEndpoint ?? ""
    try {
      const server = await SignInServer.of(login, this.platform, LIMITS)
      return "refused" in server
        ? { failed: server.refused }
        : await this.attempt({ target, login, server, signal })
    } catch (error: unknown) {
      return { failed: SignInWords.failure(error, where) }
    }
  }

  private async attempt(attempt: Attempt): Promise<SignInOutcome> {
    const { login, server } = attempt
    const pkce = await createPkce()
    const callback = await LoopbackCallback.listen(login.redirectPort, {
      state: pkce.state,
      ...(server.issuer === undefined ? {} : { issuer: server.issuer }),
      issRequired: server.issParameterRequired,
    })
    try {
      const redirectUri = callback.redirectUri()
      const url = authorizationUrl(server.authorizationEndpoint, {
        clientId: login.clientId,
        redirectUri,
        scopes: login.scopes,
        ...(login.audience === undefined ? {} : { audience: login.audience }),
        challenge: pkce.challenge,
        state: pkce.state,
      })
      if (!(await this.browser.open(url))) {
        return { failed: NOT_OPENED }
      }
      const outcome = await EngineSignIn.waited(callback.outcome, attempt.signal)
      return await this.completed(attempt, outcome, { redirectUri, verifier: pkce.verifier })
    } finally {
      await callback.close()
    }
  }

  private async completed(
    attempt: Attempt,
    outcome: CallbackOutcome | undefined,
    exchange: { readonly redirectUri: string; readonly verifier: string },
  ): Promise<SignInOutcome> {
    if (outcome === undefined) {
      return attempt.signal.aborted ? { cancelled: true } : { failed: TOO_LATE }
    }
    if (!("code" in outcome)) {
      return { failed: SignInWords.callback(outcome) }
    }
    const { target, login, server } = attempt
    const record = await requestToken(
      { url: server.tokenEndpoint, clientId: login.clientId, clientAuth: "none" },
      { type: "authorization_code", code: outcome.code, ...exchange, scopes: login.scopes },
      this.platform,
      LIMITS,
    )
    await this.entries.write(target, {
      identity: login.identity,
      origin: TargetHosts.credentialOrigins(target),
      signedInAt: record.receivedAt,
      tokenEndpoint: server.tokenEndpoint,
      ...(server.revocationEndpoint === undefined
        ? {}
        : { revocationEndpoint: server.revocationEndpoint }),
      clientId: login.clientId,
      record,
    })
    return { signedIn: EngineSignIn.signedIn(target, record) }
  }

  private static signedIn(target: EngineTarget, record: TokenRecord): string {
    const user = record.idToken === undefined ? undefined : jwtClaims(record.idToken)?.user
    return typeof user === "string"
      ? `Signed in to ${target.name} as ${user}.`
      : `Signed in to ${target.name}.`
  }

  private static waited(
    outcome: Promise<CallbackOutcome>,
    signal: AbortSignal,
  ): Promise<CallbackOutcome | undefined> {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)])
    return new Promise((resolve) => {
      if (stop.aborted) {
        resolve(undefined)
      }
      stop.addEventListener("abort", () => {
        resolve(undefined)
      })
      void outcome.then(resolve)
    })
  }
}
