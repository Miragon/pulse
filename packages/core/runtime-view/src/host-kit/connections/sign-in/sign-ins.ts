import type { Platform } from "@miragon/pulse-http"
import {
  canRefresh,
  isExpired,
  jwtClaims,
  refreshingTokens,
  revokeToken,
} from "@miragon/pulse-http/oauth"
import type { AccessTokens } from "../../../ports/index.js"
import type { Credentials } from "../connection.js"
import type { SignedInCredentials } from "../credential-store.js"
import type { EngineTarget } from "../engine-target.js"
import { TargetHosts } from "../target-hosts.js"
import { EntryTokenStore } from "./entry-token-store.js"
import type { SignInEntries, SignInEntry } from "./sign-in-entries.js"
import { SignInSettings } from "./sign-in-settings.js"

interface KeptTokens {
  readonly identity: string
  readonly signedInAt: number
  readonly tokens: AccessTokens
}

const SIGNED_OUT: Credentials = { kind: "signedOut" }
const NONE: Credentials = { kind: "none" }
const LIMITS = { timeoutMs: 30_000 }

export class SignIns implements SignedInCredentials {
  private readonly kept = new Map<string, KeptTokens>()

  constructor(
    private readonly entries: SignInEntries,
    private readonly platform: Platform,
  ) {}

  async credentialsOf(target: EngineTarget): Promise<Credentials> {
    if (target.auth.kind !== "oauth2") {
      return NONE
    }
    const login = SignInSettings.of(target.name, target.auth.login, target.endpoint)
    if ("refused" in login) {
      return { kind: "signInRefused", reason: login.refused }
    }
    const entry = await this.entries.read(target, login.identity)
    if (entry === undefined || !SignIns.renews(entry, this.platform.now())) {
      return SIGNED_OUT
    }
    if (entry.origin !== TargetHosts.credentialOrigins(target)) {
      return { kind: "savedForAnotherEndpoint", savedFor: entry.origin }
    }
    const user = entry.record.idToken === undefined ? null : jwtClaims(entry.record.idToken)?.user
    return {
      kind: "signedIn",
      tokens: this.tokensOf(target, entry),
      tokenEndpoint: entry.tokenEndpoint,
      ...(typeof user === "string" ? { identity: user } : {}),
    }
  }

  async signOut(target: EngineTarget): Promise<string> {
    const entry = await this.entries.stored(target)
    this.kept.delete(this.entries.keyOf(target))
    await this.entries.remove(target)
    if (entry === undefined) {
      return `${target.name} had no sign-in to end.`
    }
    const revoked = await this.revoked(entry)
    return revoked
      ? `Signed out of ${target.name}, and its login service ended the sign-in.`
      : `Signed out of ${target.name}. Its login service keeps the sign-in until it expires.`
  }

  private async revoked(entry: SignInEntry): Promise<boolean> {
    const { revocationEndpoint, record, clientId } = entry
    const value = record.refreshToken
    if (revocationEndpoint === undefined || value === undefined) {
      return false
    }
    try {
      await revokeToken(
        { url: revocationEndpoint, clientId, clientAuth: "none" },
        { value, hint: "refresh_token" },
        this.platform,
        LIMITS,
      )
      return true
    } catch {
      return false
    }
  }

  private tokensOf(target: EngineTarget, entry: SignInEntry): AccessTokens {
    const key = this.entries.keyOf(target)
    const kept = this.kept.get(key)
    if (kept?.identity === entry.identity && kept.signedInAt === entry.signedInAt) {
      return kept.tokens
    }
    const { identity, origin, signedInAt, tokenEndpoint, revocationEndpoint, clientId } = entry
    const stored = {
      identity,
      origin,
      signedInAt,
      tokenEndpoint,
      clientId,
      ...(revocationEndpoint === undefined ? {} : { revocationEndpoint }),
    }
    const tokens = refreshingTokens({
      endpoint: { url: entry.tokenEndpoint, clientId: entry.clientId, clientAuth: "none" },
      key,
      store: new EntryTokenStore(this.entries, target, stored),
      platform: this.platform,
      limits: LIMITS,
    })
    this.kept.set(key, { identity, signedInAt, tokens })
    return tokens
  }

  private static renews(entry: SignInEntry, now: number): boolean {
    const { record } = entry
    return (
      record.refreshRejected === undefined && (!isExpired(record, now) || canRefresh(record, now))
    )
  }
}
