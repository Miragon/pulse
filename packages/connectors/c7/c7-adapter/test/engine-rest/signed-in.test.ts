import { TokenFailure } from "@miragon/pulse-http/oauth"
import type { AccessTokens, EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { C7Adapter } from "../../src/index.js"
import { jsonAnswer, REST_URL } from "../support/fake-engine-rest.js"
import { TELEMETRY } from "../support/token-endpoint.js"

const TOKEN_ENDPOINT = "https://login.test/realms/ops/protocol/openid-connect/token"
const SIGNED_IN_HINT =
  "The engine refused the token of your sign-in. Check that the engine accepts the tokens of the profile's issuer and audience, then sign in again with Set credentials."

class SignedIn implements AccessTokens {
  readonly renewable = true
  readonly rejections: string[] = []

  constructor(
    private readonly tokens: string[],
    private readonly failure?: TokenFailure,
  ) {}

  token(): Promise<string | undefined> {
    return this.failure === undefined
      ? Promise.resolve(this.tokens[0])
      : Promise.reject(this.failure)
  }

  rejected(sent: string): Promise<boolean> {
    this.rejections.push(sent)
    const renewed = this.tokens.length > 1
    if (renewed) {
      this.tokens.shift()
    }
    return Promise.resolve(renewed)
  }
}

function engineAccepting(accepted: string) {
  const sent: (string | null)[] = []
  const adapter = new C7Adapter((input, init) => {
    const authorization = new Request(input, init).headers.get("Authorization")
    sent.push(authorization)
    return Promise.resolve(
      authorization === `Bearer ${accepted}`
        ? jsonAnswer(TELEMETRY)
        : new Response("", { status: 401, headers: { "WWW-Authenticate": "Bearer" } }),
    )
  })
  const read = (tokens: AccessTokens) => {
    const credentials: EngineCredentials = {
      kind: "signedIn",
      tokens,
      tokenEndpoint: TOKEN_ENDPOINT,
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

describe("a person's sign-in on an engine of the Camunda 7 REST API", () => {
  test("sends the token of the sign-in as a bearer token", async () => {
    const engine = engineAccepting("access-1")

    expect(await engine.read(new SignedIn(["access-1"]))).toBe("answered")

    expect(engine.sent).toEqual(["Bearer access-1"])
  })

  test("sends a renewed token once after the engine's 401, and the old one never again", async () => {
    const engine = engineAccepting("access-2")
    const tokens = new SignedIn(["access-1", "access-2"])

    expect(await engine.read(tokens)).toBe("answered")

    expect(engine.sent).toEqual(["Bearer access-1", "Bearer access-2"])
    expect(tokens.rejections).toEqual(["access-1"])
  })

  test("says the engine refused the sign-in's token when nothing renewed it", async () => {
    const engine = engineAccepting("another")

    expect(await engine.read(new SignedIn(["access-1"]))).toMatchObject({
      failure: "unauthorized",
      message: "HTTP 401 Unauthorized",
      hint: SIGNED_IN_HINT,
    })
    expect(engine.sent).toEqual(["Bearer access-1"])
  })

  test.each([
    [new TokenFailure("grant", { status: 400, error: "invalid_grant" }), "ended (invalid_grant)"],
    [new TokenFailure("expired"), "expired"],
    [new TokenFailure("client", { status: 401 }), "ended (HTTP 401)"],
  ])("asks to sign in again when the sign-in ended: %s", async (failure, why) => {
    const engine = engineAccepting("access-1")

    expect(await engine.read(new SignedIn([], failure))).toMatchObject({
      failure: "unauthorized",
      message: `Your sign-in to this engine ${why}.`,
      hint: "Sign in again with Set credentials.",
    })
    expect(engine.sent).toEqual([])
  })

  test("names the login service it cannot reach, as for client credentials", async () => {
    const engine = engineAccepting("access-1")

    expect(await engine.read(new SignedIn([], new TokenFailure("unreachable")))).toMatchObject({
      failure: "unreachable",
      message: `Cannot reach the token endpoint ${TOKEN_ENDPOINT}.`,
    })
  })
})
