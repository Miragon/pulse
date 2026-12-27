import { HttpFailure } from "@miragon/pulse-http"
import type { AnswerProblem, TokenFailure, TokenFailureKind } from "@miragon/pulse-http/oauth"
import { UnexpectedAnswerError } from "../views/unexpected-answer-error.js"
import { EngineRequestError, type TokenRequestFailure } from "./engine-request-error.js"
import type { SecretTexts } from "./secret-texts.js"

interface Words {
  readonly failure: TokenRequestFailure | "unexpected"
  readonly message: string
  readonly hint?: string
}

export type TokenSender = "client" | "signIn"

type Wording = (failure: TokenFailure, endpoint: string, sender: TokenSender) => Words

const MIB = 1024 * 1024

const ENDPOINT_HINT = "The profile's tokenEndpoint must be the URL that issues tokens."
const REQUEST_HINT =
  "Check the audience and the scopes in the profile. Pulse sends them as written."
const GRANT_HINT =
  "Check that the login service lets this client get a token for the audience and the scopes in the profile."
const CLIENT_HINT =
  "Check the client ID and the secret you entered for this engine with Set credentials."

const SIGN_IN_AGAIN = "Sign in again with Set credentials."
const SIGN_IN_ENDS: ReadonlySet<TokenFailureKind> = new Set(["client", "grant", "scope", "expired"])

const ANSWER_PROBLEMS: Readonly<Record<AnswerProblem, string>> = {
  "not-json": "The token endpoint answered without a token.",
  "no-token": "The token endpoint answered without a token.",
  "token-syntax":
    "The token endpoint answered with a token outside the Bearer token syntax (RFC 6750).",
  "token-type": "The token endpoint answered with a token of another type than Bearer.",
}

export class TokenFailures {
  private static readonly WORDING: Readonly<Record<TokenFailureKind, Wording>> = {
    client: (failure) => ({
      failure: "tokenRefused",
      message: `The token endpoint refused the client ID or secret (${TokenFailures.why(failure, 401)}).`,
      hint: CLIENT_HINT,
    }),
    scope: (failure) => TokenFailures.refusedRequest(failure),
    grant: (failure) => TokenFailures.refusedRequest(failure),
    forbidden: () => ({
      failure: "tokenForbidden",
      message: "The token endpoint refused to issue a token for this client (HTTP 403).",
      hint: GRANT_HINT,
    }),
    "rate-limited": (failure, _endpoint, sender) => ({
      failure: "tokenLimited",
      message: TokenFailures.withAgain(
        "The token endpoint limits requests from this address.",
        failure,
        sender,
      ),
    }),
    unavailable: (failure) => ({
      failure: "unanswered",
      message: `The token endpoint failed with HTTP ${String(failure.status ?? 0)}.`,
    }),
    redirect: () => ({
      failure: "unusable",
      message: "The token endpoint answered with a redirect.",
      hint: ENDPOINT_HINT,
    }),
    "too-large": (failure) => ({ failure: "unexpected", message: TokenFailures.tooLarge(failure) }),
    unexpected: (failure, endpoint) => TokenFailures.unexpected(failure, endpoint),
    unreachable: (_failure, endpoint) => ({
      failure: "unanswered",
      message: `Cannot reach the token endpoint ${endpoint}.`,
    }),
    timeout: (_failure, endpoint) => ({
      failure: "unanswered",
      message: `The token endpoint ${endpoint} did not answer in time.`,
    }),
    expired: () => ({
      failure: "tokenRefused",
      message: "The token expired, and the token endpoint gave no new one.",
    }),
  }

  static errorOf(
    failure: TokenFailure,
    tokenEndpoint: string,
    secrets: SecretTexts,
    sender: TokenSender = "client",
  ): Error {
    const shown = TokenFailures.shown(tokenEndpoint)
    const words =
      TokenFailures.signInEnded(failure, sender) ??
      TokenFailures.WORDING[failure.kind](failure, shown, sender)
    const message = secrets.masked(words.message)
    if (words.failure === "unexpected") {
      return new UnexpectedAnswerError(message, { cause: failure })
    }
    const { hint } = words
    return EngineRequestError.token(words.failure, message, {
      ...(hint === undefined ? {} : { hint: TokenFailures.withAgain(hint, failure, sender) }),
      cause: failure,
    })
  }

  private static signInEnded(failure: TokenFailure, sender: TokenSender): Words | undefined {
    if (sender !== "signIn" || !SIGN_IN_ENDS.has(failure.kind)) {
      return undefined
    }
    const why =
      failure.kind === "expired" ? "expired" : `ended (${TokenFailures.why(failure, 400)})`
    return {
      failure: "tokenRefused",
      message: `Your sign-in to this engine ${why}.`,
      hint: SIGN_IN_AGAIN,
    }
  }

  private static refusedRequest(failure: TokenFailure): Words {
    return {
      failure: "unusable",
      message: `The token endpoint refused the request (${TokenFailures.why(failure, 400)}).`,
      hint: REQUEST_HINT,
    }
  }

  private static unexpected(failure: TokenFailure, endpoint: string): Words {
    if (failure.problem !== undefined) {
      return { failure: "unexpected", message: ANSWER_PROBLEMS[failure.problem] }
    }
    return {
      failure: "unusable",
      message: `The token endpoint ${endpoint} answered with HTTP ${String(failure.status ?? 0)}.`,
      hint: ENDPOINT_HINT,
    }
  }

  private static withAgain(text: string, failure: TokenFailure, sender: TokenSender): string {
    return sender === "signIn" ? text : `${text} ${TokenFailures.again(failure)}`
  }

  private static why(failure: TokenFailure, status: number): string {
    return failure.code ?? `HTTP ${String(failure.status ?? status)}`
  }

  private static again(failure: TokenFailure): string {
    return `Pulse asks the token endpoint again ${TokenFailures.wait(failure.holdMs)} after its last answer.`
  }

  private static wait(holdMs: number): string {
    const seconds = Math.max(1, Math.ceil(holdMs / 1000))
    if (seconds % 60 === 0) {
      return TokenFailures.minutes(seconds / 60)
    }
    if (seconds < 120) {
      return seconds === 1 ? "a second" : `${String(seconds)} seconds`
    }
    return `about ${TokenFailures.minutes(Math.round(seconds / 60))}`
  }

  private static minutes(count: number): string {
    return count === 1 ? "a minute" : `${String(count)} minutes`
  }

  private static tooLarge(failure: TokenFailure): string {
    const cause = failure.cause
    const bytes = cause instanceof HttpFailure ? cause.limit : undefined
    if (bytes === undefined) {
      return "The token endpoint's answer is larger than Pulse accepts."
    }
    const size = bytes % MIB === 0 ? `${String(bytes / MIB)} MiB` : `${String(bytes)} bytes`
    return `The token endpoint answered with more than ${size}.`
  }

  private static shown(url: string): string {
    if (!URL.canParse(url)) {
      return url
    }
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  }
}
