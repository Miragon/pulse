import { HttpFailure } from "@miragon/pulse-http"
import {
  TokenFailure,
  type TokenFailureDetails,
  type TokenFailureKind,
} from "@miragon/pulse-http/oauth"
import { describe, expect, test } from "vitest"
import { SecretTexts } from "../../src/engine-rest/http/secret-texts.js"
import { TokenFailures, type TokenSender } from "../../src/engine-rest/http/token-failures.js"
import { ErrorTranslation } from "../../src/errors/error-translation.js"

const ENDPOINT = "https://login.test/realms/ops/protocol/openid-connect/token?tenant=7"
const SECRET = "s3cret-of-the-client"
const SECRETS = SecretTexts.of({
  kind: "clientCredentials",
  tokenEndpoint: ENDPOINT,
  clientId: "pulse",
  clientSecret: SECRET,
})

interface Expected {
  readonly failure: string
  readonly message: string
  readonly hint?: string
}

function worded(
  kind: TokenFailureKind,
  details: TokenFailureDetails = {},
  cause?: unknown,
  sender?: TokenSender,
): Expected {
  const error = ErrorTranslation.runtimeError(
    TokenFailures.errorOf(new TokenFailure(kind, details, cause), ENDPOINT, SECRETS, sender),
  )
  return {
    failure: error.failure,
    message: error.message,
    ...(error.hint === undefined ? {} : { hint: error.hint }),
  }
}

const AGAIN_IN_A_MINUTE = "Pulse asks the token endpoint again a minute after its last answer."

describe("what the C7 adapter says when the token endpoint gives no token", () => {
  test.each<[string, Expected]>([
    [
      "client",
      {
        failure: "unauthorized",
        message: "The token endpoint refused the client ID or secret (HTTP 401).",
        hint: `Check the client ID and the secret you entered for this engine with Set credentials. ${AGAIN_IN_A_MINUTE}`,
      },
    ],
    [
      "scope",
      {
        failure: "misconfigured",
        message: "The token endpoint refused the request (HTTP 400).",
        hint: `Check the audience and the scopes in the profile. Pulse sends them as written. ${AGAIN_IN_A_MINUTE}`,
      },
    ],
    [
      "forbidden",
      {
        failure: "forbidden",
        message: "The token endpoint refused to issue a token for this client (HTTP 403).",
        hint: `Check that the login service lets this client get a token for the audience and the scopes in the profile. ${AGAIN_IN_A_MINUTE}`,
      },
    ],
    [
      "redirect",
      {
        failure: "misconfigured",
        message: "The token endpoint answered with a redirect.",
        hint: `The profile's tokenEndpoint must be the URL that issues tokens. ${AGAIN_IN_A_MINUTE}`,
      },
    ],
    [
      "unexpected",
      {
        failure: "misconfigured",
        message:
          "The token endpoint https://login.test/realms/ops/protocol/openid-connect/token answered with HTTP 0.",
        hint: `The profile's tokenEndpoint must be the URL that issues tokens. ${AGAIN_IN_A_MINUTE}`,
      },
    ],
    [
      "unreachable",
      {
        failure: "unreachable",
        message:
          "Cannot reach the token endpoint https://login.test/realms/ops/protocol/openid-connect/token.",
      },
    ],
    ["unavailable", { failure: "unreachable", message: "The token endpoint failed with HTTP 0." }],
    [
      "expired",
      {
        failure: "unauthorized",
        message: "The token expired, and the token endpoint gave no new one.",
      },
    ],
    [
      "too-large",
      {
        failure: "unexpectedResponse",
        message: "The token endpoint's answer is larger than Pulse accepts.",
      },
    ],
  ])("%s", (kind, expected) => {
    expect(worded(kind as TokenFailureKind)).toEqual(expected)
  })

  test("names the code the endpoint sent, without the secret in it", () => {
    expect(worded("grant", { status: 400, error: `invalid_grant_${SECRET}` }).message).toBe(
      "The token endpoint refused the request (invalid_grant_***).",
    )
  })

  test("names the status of a 5xx and of an unexpected answer", () => {
    expect(worded("unavailable", { status: 503 }).message).toBe(
      "The token endpoint failed with HTTP 503.",
    )
    expect(worded("unexpected", { status: 418 }).message).toMatch(/answered with HTTP 418[.]$/)
  })

  test.each([
    ["not-json", "The token endpoint answered without a token."],
    ["no-token", "The token endpoint answered without a token."],
    [
      "token-syntax",
      "The token endpoint answered with a token outside the Bearer token syntax (RFC 6750).",
    ],
    ["token-type", "The token endpoint answered with a token of another type than Bearer."],
  ] as const)("reads a 200 with the problem %s as an unexpected answer", (problem, message) => {
    expect(worded("unexpected", { status: 200, problem })).toEqual({
      failure: "unexpectedResponse",
      message,
    })
  })

  test.each([
    [1024 * 1024, "The token endpoint answered with more than 1 MiB."],
    [1000, "The token endpoint answered with more than 1000 bytes."],
  ])("names the cap of an answer too large, %i bytes", (limit, message) => {
    const cause = new HttpFailure("too-large", {
      method: "POST",
      target: ENDPOINT,
      mayHaveApplied: false,
      limit,
    })
    expect(worded("too-large", {}, cause).message).toBe(message)
  })

  test.each([
    [500, "a second"],
    [30_000, "30 seconds"],
    [120_000, "2 minutes"],
    [150_000, "about 3 minutes"],
  ])("says when it asks again after a rate limit of %i ms", (holdMs, wait) => {
    expect(worded("rate-limited", { status: 429, holdMs })).toEqual({
      failure: "engineFailure",
      message: `The token endpoint limits requests from this address. Pulse asks the token endpoint again ${wait} after its last answer.`,
    })
  })

  test.each<[TokenFailureKind, TokenFailureDetails, Expected]>([
    [
      "rate-limited",
      { status: 429, holdMs: 120_000 },
      {
        failure: "engineFailure",
        message: "The token endpoint limits requests from this address.",
      },
    ],
    [
      "forbidden",
      { status: 403 },
      {
        failure: "forbidden",
        message: "The token endpoint refused to issue a token for this client (HTTP 403).",
        hint: "Check that the login service lets this client get a token for the audience and the scopes in the profile.",
      },
    ],
    [
      "redirect",
      { status: 302 },
      {
        failure: "misconfigured",
        message: "The token endpoint answered with a redirect.",
        hint: "The profile's tokenEndpoint must be the URL that issues tokens.",
      },
    ],
    [
      "unexpected",
      { status: 418 },
      {
        failure: "misconfigured",
        message:
          "The token endpoint https://login.test/realms/ops/protocol/openid-connect/token answered with HTTP 418.",
        hint: "The profile's tokenEndpoint must be the URL that issues tokens.",
      },
    ],
  ])("names no hold to a person's sign-in, which keeps none: %s", (kind, details, expected) => {
    expect(worded(kind, details, undefined, "signIn")).toEqual(expected)
  })

  test("shows an endpoint it cannot parse as it is", () => {
    const error = TokenFailures.errorOf(new TokenFailure("timeout"), "not a url", SecretTexts.NONE)
    expect(error.message).toBe("The token endpoint not a url did not answer in time.")
  })
})
