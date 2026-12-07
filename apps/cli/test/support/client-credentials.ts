/**
 * The client credentials grant for unit tests: a resolved configuration, a token endpoint that
 * answers each request with the next of its replies (the last one again when they run out) and
 * records the form it was sent, and the runs of one machine (a shared file system, lock and
 * clock), each with a provider of its own, as separate `pulse` processes have.
 */

import { clientCredentialsAuth } from "../../src/auth/oauth/client-provider.js"
import type { ClientCredentialsConfig } from "../../src/config/types.js"
import type { EngineAnswer } from "./c8-loopback.js"
import { fakeCluster } from "./fake-cluster.js"
import { type FakeRuntime, fakeRuntime } from "./fake-runtime.js"
import { oauthDeps, TOKEN_DIR } from "./oauth.js"

export const CLIENT_TOKEN_ENDPOINT = "https://login.example.com/oauth/token"

export const CLIENT_CONFIG: ClientCredentialsConfig = {
  type: "clientCredentials",
  tokenEndpoint: CLIENT_TOKEN_ENDPOINT,
  clientId: "pulse-reader",
  clientSecret: "reader-secret",
  audience: "zeebe-api",
  scopes: [],
  profile: "c8",
  sources: {
    tokenEndpoint: "profile",
    clientId: "profile",
    clientSecret: "env",
    scopes: "default",
    audience: "profile",
  },
}

/** A token answer of `token`, valid for `expiresIn` seconds; it names no lifetime for null. */
export function tokenReply(token: string, expiresIn: number | null = 300): () => Response {
  const lifetime = expiresIn === null ? {} : { expires_in: expiresIn }
  return () => Response.json({ access_token: token, token_type: "Bearer", ...lifetime })
}

/** An error answer of the token endpoint: RFC 6749's `error` as JSON, or a bare status. */
export function refusal(status: number, error?: string, headers: Record<string, string> = {}) {
  return () =>
    error === undefined
      ? new Response(null, { status, headers })
      : Response.json({ error, error_description: `${error} said` }, { status, headers })
}

export interface ClientMachine {
  readonly runtime: FakeRuntime
  /** The forms the token endpoint was sent. */
  readonly forms: URLSearchParams[]
  advance(ms: number): void
  /** One run: a provider of its own, the token it sends, or the error it fails with. */
  run(config?: ClientCredentialsConfig): Promise<string | Error>
}

/** The URL a fetch asks. */
export const urlOf = (input: string | URL | Request): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url

/** A token endpoint answering with `replies` in turn, the forms it was sent in `forms`. */
function tokenEndpoint(replies: readonly (() => Response)[], forms: URLSearchParams[]) {
  return (init?: RequestInit): Promise<Response> => {
    forms.push(new URLSearchParams(typeof init?.body === "string" ? init.body : ""))
    const reply = replies[Math.min(forms.length, replies.length) - 1]
    return reply === undefined
      ? Promise.reject(new TypeError("fetch failed"))
      : Promise.resolve(reply())
  }
}

/** One machine whose runs ask a token endpoint that answers with `replies` in turn. */
export function clientMachine(replies: readonly (() => Response)[]): ClientMachine {
  let now = 1_700_000_000_000
  const forms: URLSearchParams[] = []
  const answer = tokenEndpoint(replies, forms)
  const fetch = (_input: string | URL | Request, init?: RequestInit) => answer(init)
  const runtime = fakeRuntime({ fetch, now: () => now })
  return {
    runtime,
    forms,
    advance: (ms) => {
      now += ms
    },
    run: async (config = CLIENT_CONFIG) => {
      const provider = clientCredentialsAuth(config, oauthDeps(runtime))
      try {
        const sent = await provider.credential.authorization()
        return sent?.header.replace(/^Bearer /, "") ?? ""
      } catch (error) {
        return error as Error
      }
    },
  }
}

/** The variables that sign a run in to a cluster with CLIENT_CONFIG's client, no profile. */
export const CLIENT_ENV = {
  PULSE_CLI_FLAVOR: "camunda8",
  PULSE_CLI_AUTH: "clientCredentials",
  PULSE_CLI_OAUTH_TOKEN_ENDPOINT: CLIENT_TOKEN_ENDPOINT,
  PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader",
  PULSE_CLI_OAUTH_CLIENT_SECRET: "reader-secret",
  PULSE_CLI_OAUTH_AUDIENCE: "zeebe-api",
}

/**
 * A cluster (fake-cluster.ts) and its token endpoint at CLIENT_TOKEN_ENDPOINT, which answers each
 * request with the next of `replies` (the last one again) and records the form it was sent.
 */
export function clientCluster(replies: readonly (() => Response)[], answer?: EngineAnswer) {
  const cluster = fakeCluster(answer)
  const forms: URLSearchParams[] = []
  const token = tokenEndpoint(replies, forms)
  const fetch = (input: string | URL | Request, init?: RequestInit) =>
    urlOf(input) === CLIENT_TOKEN_ENDPOINT ? token(init) : cluster.fetch(input, init)
  return { fetch, forms, requests: cluster.requests }
}

/** The files of the client credentials grant in the token directory. */
export function clientFiles(runtime: FakeRuntime): string[] {
  return [...runtime.files.keys()].filter((path) => path.startsWith(`${TOKEN_DIR}/client-`))
}
