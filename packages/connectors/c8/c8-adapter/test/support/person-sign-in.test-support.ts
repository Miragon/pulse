import type { Platform } from "@miragon/pulse-http"
import {
  authorizationUrl,
  callbackResult,
  createPkce,
  memoryTokenStore,
  type Pkce,
  refreshingTokens,
  requestToken,
  type TokenEndpoint,
  type TokenRecord,
} from "@miragon/pulse-http/oauth"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import type { RunningCluster, SignInOrigins } from "./engine-container.js"

export interface PersonSignIn {
  readonly credentials: Extract<EngineCredentials, { readonly kind: "signedIn" }>
  readonly record: TokenRecord
  refreshes(): number
  expire(): Promise<void>
}

const CLIENT_ID = "pulse-person"
const REDIRECT_URI = "http://127.0.0.1:53682/callback"
const SCOPES = ["openid", "offline_access"]
const REALM_PATH = "/realms/pulse"
const PROTOCOL_PATH = `${REALM_PATH}/protocol/openid-connect`
const STORE_KEY = "person"
const LIMITS = { timeoutMs: 30_000 }
const BROWSER_TIMEOUT_MS = 60_000
const PAST_EXPIRY_MS = 1_000
const PAGE_EXCERPT = 1_500
const LOGIN_FORM = /<form[^>]*\bid="kc-form-login"[^>]*\baction="([^"]+)"/s

class CookieJar {
  private readonly cookies = new Map<string, string>()

  remember(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair = ""] = line.split(";")
      const index = pair.indexOf("=")
      if (index > 0) {
        this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1))
      }
    }
  }

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ")
  }
}

class SignInPlatform implements Platform {
  tokenRequests = 0
  private skewMs = 0

  constructor(private readonly tokenEndpoint: string) {}

  readonly fetch: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString()
    if (url === this.tokenEndpoint) {
      this.tokenRequests += 1
    }
    return fetch(input, init)
  }

  now(): number {
    return Date.now() + this.skewMs
  }

  passExpiry(expiresAt: number): void {
    this.skewMs += expiresAt - this.now() + PAST_EXPIRY_MS
  }
}

async function loginFormOf(url: string, jar: CookieJar): Promise<string> {
  const page = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(BROWSER_TIMEOUT_MS),
  })
  jar.remember(page)
  const html = await page.text()
  const action = LOGIN_FORM.exec(html)?.[1]
  if (page.status !== 200 || action === undefined) {
    throw new Error(
      `Keycloak shows no login form at ${url}: HTTP ${page.status}\n${html.slice(0, PAGE_EXCERPT)}`,
    )
  }
  return action.replaceAll("&amp;", "&")
}

function rebased(action: string, { origin, frontend }: SignInOrigins): string {
  if (!action.startsWith(`${frontend}/`)) {
    throw new Error(`Keycloak's login form posts to ${action}, not below its frontend ${frontend}`)
  }
  return `${origin}${action.slice(frontend.length)}`
}

async function callbackOf(
  url: string,
  origins: SignInOrigins,
  username: string,
): Promise<URLSearchParams> {
  const jar = new CookieJar()
  const action = rebased(await loginFormOf(url, jar), origins)
  const answer = await fetch(action, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: jar.header() },
    body: new URLSearchParams({ username, password: `${username}-password`, credentialId: "" }),
    signal: AbortSignal.timeout(BROWSER_TIMEOUT_MS),
  })
  const location = answer.headers.get("location")
  if (answer.status !== 302 || location?.startsWith(`${REDIRECT_URI}?`) !== true) {
    const page = (await answer.text()).slice(0, PAGE_EXCERPT)
    throw new Error(
      `Keycloak did not send ${username} back to the callback: HTTP ${answer.status}\n${page}`,
    )
  }
  return new URL(location).searchParams
}

async function codeOf(origins: SignInOrigins, username: string, pkce: Pkce): Promise<string> {
  const url = authorizationUrl(`${origins.origin}${PROTOCOL_PATH}/auth`, {
    clientId: CLIENT_ID,
    redirectUri: REDIRECT_URI,
    scopes: SCOPES,
    challenge: pkce.challenge,
    state: pkce.state,
  })
  const callback = callbackResult(await callbackOf(url, origins, username), {
    state: pkce.state,
    issuer: `${origins.frontend}${REALM_PATH}`,
    issRequired: true,
  })
  if (!("code" in callback)) {
    throw new Error(`The callback of ${username}'s login completes none: ${callback.problem}`)
  }
  return callback.code
}

export async function signInAs(cluster: RunningCluster, username: string): Promise<PersonSignIn> {
  const origins = cluster.signIn
  if (origins === undefined) {
    throw new Error("The cluster runs no Keycloak a person signs in at")
  }
  const tokenEndpoint = `${origins.origin}${PROTOCOL_PATH}/token`
  const endpoint: TokenEndpoint = { url: tokenEndpoint, clientId: CLIENT_ID, clientAuth: "none" }
  const platform = new SignInPlatform(tokenEndpoint)
  const pkce = await createPkce()
  const code = await codeOf(origins, username, pkce)
  const record = await requestToken(
    endpoint,
    {
      type: "authorization_code",
      code,
      redirectUri: REDIRECT_URI,
      verifier: pkce.verifier,
      scopes: SCOPES,
    },
    platform,
    LIMITS,
  )
  const store = memoryTokenStore()
  await store.write(STORE_KEY, record)
  const tokens = refreshingTokens({ endpoint, key: STORE_KEY, store, platform, limits: LIMITS })
  const signedInAfter = platform.tokenRequests
  return {
    credentials: { kind: "signedIn", tokens, tokenEndpoint },
    record,
    refreshes: () => platform.tokenRequests - signedInAfter,
    expire: async () => {
      const expiresAt = (await store.read(STORE_KEY))?.expiresAt
      if (expiresAt === undefined) {
        throw new Error(`The token of ${username}'s sign-in names no expiry`)
      }
      platform.passExpiry(expiresAt)
    },
  }
}
