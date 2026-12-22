import { failureOf, isOutcomeUnknown, isUnknownEndpoint } from "@miragon/pulse-c7-core"
import {
  type HttpAnswer,
  type Intent,
  type Problem,
  problemOf,
  statusTextOf,
} from "@miragon/pulse-http"
import { Present } from "../present.js"
import { EngineRequestError } from "./engine-request-error.js"
import { SecretTexts } from "./secret-texts.js"
import type { TokenSender } from "./token-failures.js"

export interface AnswerContext {
  readonly cause?: unknown
  readonly intent?: Intent
  readonly loginSent?: boolean
  readonly tokenSent?: TokenSender
  readonly secrets?: SecretTexts
}

const ROOT_HINT =
  "Check that the engine URL points at the REST API root itself, such as http://localhost:8080/engine-rest."
const NO_LOGIN_HINT =
  "The engine asks for a login, and Pulse sent none. Add one with Set credentials."
const SIGNED_IN_HINT =
  "The engine refused the token of your sign-in. Check that the engine accepts the tokens of the profile's issuer and audience, then sign in again with Set credentials."
const REFUSED_TOKEN_HINT =
  "The engine refused this client's token. Check that the engine accepts the tokens of the profile's tokenEndpoint and the audience the profile names. If the client ID or secret changed, enter them again with Set credentials."

export class ErrorAnswers {
  static errorOf(answer: HttpAnswer, context: AnswerContext = {}): EngineRequestError {
    const problem = problemOf(answer)
    const status = ErrorAnswers.statusLine(answer.status, answer.statusText)
    const secrets = context.secrets ?? SecretTexts.NONE
    const message =
      problem.message === undefined ? status : `${status}: ${secrets.masked(problem.message)}`
    return EngineRequestError.answered(
      answer.status,
      message,
      Present.fields({
        engineType: problem.type,
        hint: ErrorAnswers.hintOf(answer.status, problem, context),
        mayHaveApplied:
          context.intent === "write" && isOutcomeUnknown(failureOf(answer.status, problem)),
        cause: context.cause,
      }),
    )
  }

  static statusLine(status: number, statusText = ""): string {
    return [`HTTP ${String(status)}`, statusTextOf(status, statusText)].filter(Boolean).join(" ")
  }

  private static hintOf(
    status: number,
    problem: Problem,
    context: AnswerContext,
  ): string | undefined {
    if (status === 401 && context.tokenSent !== undefined) {
      return context.tokenSent === "signIn" ? SIGNED_IN_HINT : REFUSED_TOKEN_HINT
    }
    if (status === 401 && context.loginSent === false) {
      return NO_LOGIN_HINT
    }
    return isUnknownEndpoint(failureOf(status, problem)) ? ROOT_HINT : undefined
  }
}
