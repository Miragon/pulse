import { TokenFailure } from "@miragon/pulse-http/oauth"
import { describe, expect, test } from "vitest"
import { SignInWords } from "../../../src/host-kit/connections/sign-in/sign-in-words.js"

const WHERE = "https://login.example.com/realms/ops"

describe("the words of a sign-in that signs no one in", () => {
  test.each([
    [
      { problem: "state" } as const,
      "The sign-in answer belongs to another sign-in. Sign in again.",
    ],
    [
      { problem: "iss" } as const,
      "The sign-in answer came from another issuer than the profile's, so Pulse dropped it. Close other sign-in tabs and sign in again.",
    ],
  ])("say why the answer %j is dropped", (problem, words) => {
    expect(SignInWords.callback(problem)).toBe(words)
  })

  test.each([
    [
      new TokenFailure("client", { status: 401, error: "unauthorized_client" }),
      "The login service refused the client (unauthorized_client). Check that the profile's auth.clientId names a public client that may sign in with PKCE.",
    ],
    [
      new TokenFailure("scope", { status: 400, error: "invalid_scope" }),
      "The login service refused the scopes in the profile (invalid_scope).",
    ],
    [new TokenFailure("unreachable"), `Cannot reach the login service at ${WHERE}.`],
    [new TokenFailure("timeout"), `Cannot reach the login service at ${WHERE}.`],
    [
      new TokenFailure("unavailable", { status: 503 }),
      `The login service at ${WHERE} gave no token (HTTP 503).`,
    ],
  ])("say why the login service gave no token: %s", (failure, words) => {
    expect(SignInWords.failure(failure, WHERE)).toBe(words)
  })

  test("say what else went wrong, in its own words", () => {
    expect(SignInWords.failure(new Error("the editor closed"), WHERE)).toBe(
      "Pulse could not sign you in: the editor closed",
    )
    expect(SignInWords.failure("gone", WHERE)).toBe("Pulse could not sign you in: gone")
  })
})
