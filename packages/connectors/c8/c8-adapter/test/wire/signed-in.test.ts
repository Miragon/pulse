import { TokenFailure } from "@miragon/pulse-http/oauth"
import type { AccessTokens, EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import { jsonAnswer, problem, REST_URL } from "../support/fake-camunda-rest.js"
import {
  SIGN_IN_AGAIN,
  SIGN_IN_TOKEN_ENDPOINT,
  SIGNED_IN_HINT,
  SignedInTokens,
} from "../support/signed-in-tokens.js"

const SECONDARY_STORAGE_HINT =
  "Pulse reads the cluster's search API, which needs secondary storage such as Elasticsearch, OpenSearch or a relational database."

function clusterAccepting(accepted: string, refusal: () => Response = () => unauthorized()) {
  const sent: (string | null)[] = []
  const adapter = new C8Adapter(
    (input, init) => {
      const authorization = new Request(input, init).headers.get("Authorization")
      sent.push(authorization)
      return Promise.resolve(
        authorization === `Bearer ${accepted}`
          ? jsonAnswer({ gatewayVersion: "8.10.8" })
          : refusal(),
      )
    },
    () => 0,
  )
  const read = (tokens: AccessTokens) => {
    const credentials: EngineCredentials = {
      kind: "signedIn",
      tokens,
      tokenEndpoint: SIGN_IN_TOKEN_ENDPOINT,
    }
    return adapter
      .runtime({ endpoint: REST_URL, credentials })
      .describeEngine()
      .then(
        () => "answered",
        (error: unknown) => error,
      )
  }
  return { sent, read }
}

function unauthorized(): Response {
  return new Response("", { status: 401, headers: { "WWW-Authenticate": "Bearer" } })
}

describe("a person's sign-in on a cluster", () => {
  test("sends the token of the sign-in as a bearer token", async () => {
    const cluster = clusterAccepting("access-1")

    expect(await cluster.read(new SignedInTokens(["access-1"]))).toBe("answered")

    expect(cluster.sent).toEqual(["Bearer access-1"])
  })

  test("sends a renewed token once after the cluster's 401, and the old one never again", async () => {
    const cluster = clusterAccepting("access-2")
    const tokens = new SignedInTokens(["access-1", "access-2"])

    expect(await cluster.read(tokens)).toBe("answered")

    expect(cluster.sent).toEqual(["Bearer access-1", "Bearer access-2"])
    expect(tokens.rejections).toEqual(["access-1"])
  })

  test("says the cluster refused the sign-in's token when nothing renewed it", async () => {
    const cluster = clusterAccepting("another")

    expect(await cluster.read(new SignedInTokens(["access-1"]))).toMatchObject({
      failure: "unauthorized",
      message: "HTTP 401 Unauthorized",
      hint: SIGNED_IN_HINT,
    })
    expect(cluster.sent).toEqual(["Bearer access-1"])
  })

  test.each([
    [new TokenFailure("grant", { status: 400, error: "invalid_grant" }), "ended (invalid_grant)"],
    [new TokenFailure("scope", { status: 400, error: "invalid_scope" }), "ended (invalid_scope)"],
    [new TokenFailure("expired"), "expired"],
    [new TokenFailure("client", { status: 401 }), "ended (HTTP 401)"],
  ])("asks to sign in again when the sign-in ended: %s", async (failure, why) => {
    const cluster = clusterAccepting("access-1")

    expect(await cluster.read(new SignedInTokens([], { token: failure }))).toMatchObject({
      failure: "unauthorized",
      message: `Your sign-in to this cluster ${why}.`,
      hint: SIGN_IN_AGAIN,
    })
    expect(cluster.sent).toEqual([])
  })

  test("asks to sign in again when the renewal after the cluster's 401 ends the sign-in", async () => {
    const cluster = clusterAccepting("another")
    const renewal = new TokenFailure("grant", { status: 400, error: "invalid_grant" })

    expect(await cluster.read(new SignedInTokens(["access-1"], { renewal }))).toMatchObject({
      failure: "unauthorized",
      message: "Your sign-in to this cluster ended (invalid_grant).",
      hint: SIGN_IN_AGAIN,
    })
    expect(cluster.sent).toEqual(["Bearer access-1"])
  })

  test("names the login service it cannot reach, as for client credentials", async () => {
    const cluster = clusterAccepting("access-1")
    const token = new TokenFailure("unreachable")

    expect(await cluster.read(new SignedInTokens([], { token }))).toMatchObject({
      failure: "unreachable",
      message: `Cannot reach the token endpoint ${SIGN_IN_TOKEN_ENDPOINT}.`,
    })
  })

  test.each([
    [
      new TokenFailure("forbidden", { status: 403 }),
      {
        failure: "forbidden",
        message: "The token endpoint refused to issue a token for this client (HTTP 403).",
        hint: "Check that the login service lets this client get a token for the audience and the scopes in the profile.",
      },
    ],
    [
      new TokenFailure("rate-limited", { status: 429 }),
      {
        failure: "engineFailure",
        message: "The token endpoint limits requests from this address.",
      },
    ],
  ])(
    "never promises a wait of the token endpoint, which a sign-in keeps none of: %s",
    async (token, words) => {
      const cluster = clusterAccepting("access-1")

      expect(await cluster.read(new SignedInTokens([], { token }))).toMatchObject(words)
    },
  )

  test("keeps the cluster's own words and hints on a 403 to the sign-in's token", async () => {
    const plain = clusterAccepting("another", () => new Response("", { status: 403 }))
    const storage = clusterAccepting("another", () =>
      problem(403, "FORBIDDEN", "This endpoint requires a secondary storage, but none is set."),
    )

    const refused = await plain.read(new SignedInTokens(["access-1"]))

    expect(refused).toMatchObject({ failure: "forbidden", message: "HTTP 403 Forbidden" })
    expect((refused as { hint?: string }).hint).toBeUndefined()
    expect(await storage.read(new SignedInTokens(["access-1"]))).toMatchObject({
      hint: SECONDARY_STORAGE_HINT,
    })
  })
})
