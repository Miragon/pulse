import type { CamundaTokenProblem, CamundaTokenTrouble } from "@miragon/pulse-c8-core"
import { HttpFailure } from "@miragon/pulse-http"
import type { AnswerProblem, TokenFailure, TokenFailureKind } from "@miragon/pulse-http/oauth"
import type { TokenReason, TokenSender } from "./wire-reason.js"

const TROUBLES: Readonly<Record<TokenFailureKind, CamundaTokenTrouble>> = {
  client: "client",
  scope: "scope",
  grant: "grant",
  forbidden: "forbidden",
  "rate-limited": "rate-limited",
  unavailable: "unavailable",
  redirect: "redirect",
  "too-large": "too-large",
  unexpected: "unexpected",
  unreachable: "unreachable",
  timeout: "timeout",
  expired: "expired",
}

const SIGN_IN_ENDS: ReadonlySet<CamundaTokenTrouble> = new Set([
  "client",
  "grant",
  "scope",
  "expired",
])

const PROBLEMS: Readonly<Record<AnswerProblem, CamundaTokenProblem>> = {
  "not-json": "not-json",
  "no-token": "no-token",
  "token-syntax": "token-syntax",
  "token-type": "token-type",
}

export class TokenReasons {
  static of(failure: TokenFailure, tokenEndpoint: string, sender: TokenSender): TokenReason {
    return {
      kind: "token",
      trouble: TROUBLES[failure.kind],
      sender,
      endpoint: TokenReasons.shown(tokenEndpoint),
      status: failure.status,
      code: failure.code,
      problem: failure.problem === undefined ? undefined : PROBLEMS[failure.problem],
      holdMs: failure.holdMs,
      capBytes: TokenReasons.capOf(failure),
      cause: failure,
    }
  }

  static endsSignIn(reason: TokenReason): boolean {
    return reason.sender === "signIn" && SIGN_IN_ENDS.has(reason.trouble)
  }

  private static capOf(failure: TokenFailure): number | undefined {
    const cause = failure.cause
    return failure.kind === "too-large" && cause instanceof HttpFailure ? cause.limit : undefined
  }

  private static shown(url: string): string {
    if (!URL.canParse(url)) {
      return url
    }
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  }
}
