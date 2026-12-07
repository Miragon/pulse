/**
 * The token variants of C8Failures.kindOf through the whole path of a read of a cluster signed in
 * with client credentials (the provider, the CLI's client, the transport, c8-core's runtime and
 * `clusterError`): each keeps the code of the token request's words (client-errors.ts, owner
 * decision F130), so a client the token endpoint refuses exits 4, a refused scope or grant 3, a
 * 429, 408 or 425 RETRY_LATER 8, a 5xx 7 and no answer 8; the next run, which the hold of that
 * failure keeps from the token endpoint, fails with the same code, kind and words. A trouble the
 * package adds fails to compile in TROUBLES.
 */

import { C8Failures, C8Runtime, type CamundaTokenTrouble } from "@miragon/pulse-c8-core"
import type { RuntimeFailure } from "@miragon/pulse-engine-core"
import { isSecretHeader } from "@miragon/pulse-profile"
import { describe, expect, it } from "vitest"
import {
  CLIENT_CONFIG,
  CLIENT_TOKEN_ENDPOINT,
  refusal,
  urlOf,
} from "../../../test/support/client-credentials.js"
import { clusterWorld } from "../../../test/support/c8-cluster-world.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { fakeRuntime } from "../../../test/support/fake-runtime.js"
import { oauthDeps } from "../../../test/support/oauth.js"
import { clientCredentialsAuth } from "../../auth/oauth/client-provider.js"
import type { ErrorCode, PulseCliError } from "../../errors.js"
import { createClient } from "../../http/client.js"
import { clusterError, wordsOf } from "./failures.js"
import { clusterTransport, failureOf } from "./transport.js"

type TokenAnswer = () => Response | Promise<Response>

/** A token endpoint that never answers within the deadline. */
const silent: TokenAnswer = () => new Promise(() => undefined)
const unreachable: TokenAnswer = () => Promise.reject(new TypeError("fetch failed"))

const noJson: TokenAnswer = () =>
  new Response("<html/>", { headers: { "content-type": "text/html" } })
const noToken: TokenAnswer = () => Response.json({ token_type: "Bearer" })
const dpop: TokenAnswer = () => Response.json({ access_token: "tok-1", token_type: "DPoP" })

/** Each trouble: how the token endpoint makes it, the kind c8-core gives it, the code and exit. */
const TROUBLES: Readonly<
  Record<
    CamundaTokenTrouble,
    readonly (readonly [TokenAnswer, RuntimeFailure, ErrorCode, number])[] | string
  >
> = {
  client: [[refusal(401, "invalid_client"), "unauthorized", "UNAUTHORIZED", 4]],
  scope: [[refusal(400, "invalid_scope"), "misconfigured", "CONFIG", 3]],
  grant: [[refusal(400, "invalid_request"), "misconfigured", "CONFIG", 3]],
  forbidden: [[refusal(403), "forbidden", "FORBIDDEN", 4]],
  "rate-limited": [[refusal(429), "engineFailure", "RETRY_LATER", 8]],
  unavailable: [
    [refusal(408), "unreachable", "RETRY_LATER", 8],
    [refusal(425), "unreachable", "RETRY_LATER", 8],
    [refusal(500), "unreachable", "HTTP_SERVER_ERROR", 7],
    [refusal(503), "unreachable", "HTTP_SERVER_ERROR", 7],
  ],
  redirect: [
    [
      refusal(302, undefined, { location: "https://sso.example.com" }),
      "misconfigured",
      "CONFIG",
      3,
    ],
  ],
  unexpected: [
    [refusal(418), "misconfigured", "CONFIG", 3],
    [noJson, "unexpectedResponse", "CONFIG", 3],
    [noToken, "unexpectedResponse", "CONFIG", 3],
    [dpop, "unexpectedResponse", "CONFIG", 3],
  ],
  unreachable: [[unreachable, "unreachable", "NETWORK", 8]],
  timeout: [[silent, "unreachable", "TIMEOUT", 8]],
  "too-large": "the CLI caps no answer, a token endpoint's neither",
  expired: "a client asks for a new token whenever it needs one: nothing expires unrenewed",
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

/**
 * A cluster whose token endpoint answers `answer`, on one machine: each `read()` is a run of its
 * own reading the cluster's version, and `asked` counts the token requests.
 */
function clusterOf(answer: TokenAnswer) {
  const cluster = fakeCluster(clusterWorld)
  let asked = 0
  const fetch: Fetch = (input, init) => {
    if (urlOf(input) !== CLIENT_TOKEN_ENDPOINT) return cluster.fetch(input, init)
    asked += 1
    return Promise.resolve(answer())
  }
  const runtime = fakeRuntime({ fetch })
  return { cluster, asked: () => asked, read: () => versionRead(runtime, fetch) }
}

/** The CLI's error of a run reading the cluster's version, and the kind c8-core gives it. */
async function versionRead(runtime: ReturnType<typeof fakeRuntime>, fetch: Fetch) {
  const auth = clientCredentialsAuth(CLIENT_CONFIG, oauthDeps(runtime, { timeoutMs: 50 }))
  const client = createClient({
    url: CLUSTER_URL,
    fetch,
    auth,
    timeoutMs: 50,
    now: Date.now,
    isSecretHeader,
  })
  const transport = clusterTransport({ baseUrl: CLUSTER_URL, headers: {} }, client)
  const wire = await transport.get("/topology").catch((caught: unknown) => caught)
  const runtimeOfCluster = C8Runtime.over(transport, { wordsOf })
  const error = await runtimeOfCluster
    .describeEngine()
    .catch((caught: unknown) => clusterError(caught))
  const fields = failureOf(wire)
  return {
    error: error as PulseCliError,
    kind: fields === undefined ? undefined : C8Failures.kindOf(fields),
  }
}

/** The CLI's error of one run when the token endpoint answers `answer`, and the cluster. */
async function versionFailure(answer: TokenAnswer) {
  const world = clusterOf(answer)
  return { ...(await world.read()), cluster: world.cluster }
}

const answered = Object.entries(TROUBLES).flatMap(([trouble, cases]) =>
  typeof cases === "string" ? [] : cases.map((kase) => [trouble, kase] as const),
)

describe("a read of a cluster whose token request gave no token", () => {
  it.each(answered)(
    "%s keeps the code of the token request's words",
    async (_trouble, [answer, kind, code, exit]) => {
      const result = await versionFailure(answer)
      expect([result.kind, result.error.code, result.error.exitCode]).toEqual([kind, code, exit])
      expect(result.cluster.requests).toEqual([])
    },
  )

  it.each(answered)(
    "%s holds the next run with the same code, kind and words, sending nothing",
    async (_trouble, [answer]) => {
      const world = clusterOf(answer)
      const first = await world.read()
      const held = await world.read()
      const { code, exitCode, message, details } = held.error
      expect([held.kind, code, exitCode]).toEqual([
        first.kind,
        first.error.code,
        first.error.exitCode,
      ])
      expect(message).toMatch(/, held since \S+: nothing was sent$/)
      expect(message.replace(/, held since \S+: nothing was sent$/, "")).toBe(first.error.message)
      expect(details.hint).toBe(first.error.details.hint)
      expect([world.asked(), world.cluster.requests]).toEqual([1, []])
    },
  )

  it("names why the CLI never meets the troubles it leaves out", () => {
    const left = Object.entries(TROUBLES).filter(([, cases]) => typeof cases === "string")
    expect(left.map(([trouble]) => trouble)).toEqual(["too-large", "expired"])
  })

  it("words a refused client with the source of its secret and when it is asked again", async () => {
    const { error } = await versionFailure(refusal(401, "invalid_client"))
    expect(error.message).toBe(
      "The token endpoint refused client pulse-reader (invalid_client: invalid_client said)",
    )
    expect(error.details.hint).toMatch(
      /^Check the client id and its secret \(PULSE_CLI_OAUTH_CLIENT_SECRET\), and that the client may use the client credentials grant\. pulse asks the token endpoint again from \S+, in every run of this client; `pulse auth logout` ends the wait now\.$/,
    )
    expect(error.details.request).toEqual({ method: "POST", url: CLIENT_TOKEN_ENDPOINT })
  })
})
