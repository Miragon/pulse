import { RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"
import {
  EngineRequestError,
  EngineTexts,
  Present,
  UnexpectedAnswerError,
  type EngineRequestFailure,
} from "../engine-rest/index.js"
import { Redaction } from "../writing/redaction.js"

type Refusal = "byEngine" | "beforeWork"

const MAY_HAVE_APPLIED =
  "The engine may have applied the change, so check its state before you try again."

const WITHOUT_STATUS: Readonly<Record<EngineRequestFailure, RuntimeFailure>> = {
  refused: "misconfigured",
  readOnly: "unsupported",
  unusable: "misconfigured",
  unanswered: "unreachable",
  answered: "misconfigured",
  tokenRefused: "unauthorized",
  tokenForbidden: "forbidden",
  tokenLimited: "engineFailure",
}

export class ErrorTranslation {
  static async translated<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work()
    } catch (error: unknown) {
      throw RuntimeError.is(error) ? error : ErrorTranslation.runtimeError(error)
    }
  }

  static runtimeError(error: unknown): RuntimeError {
    return ErrorTranslation.runtimeErrorOf(
      error,
      Redaction.NOTHING,
      EngineRequestError.hintOf(error),
    )
  }

  static async commanded<Result>(
    work: () => Promise<Result>,
    redaction: Redaction = Redaction.NOTHING,
  ): Promise<Result> {
    try {
      return await work()
    } catch (error: unknown) {
      throw ErrorTranslation.commandErrorOf(error, redaction, "byEngine")
    }
  }

  static async submitted<Result>(
    work: () => Promise<Result>,
    redaction: Redaction,
  ): Promise<Result> {
    try {
      return await work()
    } catch (error: unknown) {
      throw ErrorTranslation.commandErrorOf(error, redaction, "beforeWork")
    }
  }

  static isErrorAnswer(error: unknown): boolean {
    const status = EngineRequestError.statusOf(error)
    return status !== undefined && status >= 400 && status !== 401 && status !== 403
  }

  static mayHaveApplied(error: unknown): boolean {
    const failed = error instanceof EngineRequestError || error instanceof UnexpectedAnswerError
    return failed && error.mayHaveApplied
  }

  private static runtimeErrorOf(
    error: unknown,
    redaction: Redaction,
    hint: string | undefined,
  ): RuntimeError {
    const details = { cause: error, ...Present.fields({ hint }) }
    if (error instanceof EngineRequestError) {
      return new RuntimeError(
        ErrorTranslation.failureOf(error),
        ErrorTranslation.shown(error.message, redaction),
        details,
      )
    }
    const message = error instanceof UnexpectedAnswerError ? error.message : String(error)
    return new RuntimeError(
      "unexpectedResponse",
      ErrorTranslation.shown(message, redaction),
      details,
    )
  }

  private static failureOf(error: EngineRequestError): RuntimeFailure {
    const status = error.status
    if (status === undefined) {
      return WITHOUT_STATUS[error.failure]
    }
    if (status === 401 || status === 403) {
      return status === 403 ? "forbidden" : "unauthorized"
    }
    return status < 400 || status === 404 ? "misconfigured" : "engineFailure"
  }

  private static isArgument(error: unknown): boolean {
    return error instanceof EngineRequestError && error.failure === "refused"
  }

  private static isRefused(error: unknown, refusal: Refusal): boolean {
    if (!ErrorTranslation.isErrorAnswer(error) || EngineRequestError.namesNoException(error)) {
      return false
    }
    return refusal === "byEngine" || (EngineRequestError.statusOf(error) ?? 0) < 500
  }

  private static hintOf(error: unknown, refusal: Refusal): string | undefined {
    const hint = EngineRequestError.hintOf(error)
    if (refusal === "beforeWork" || !ErrorTranslation.mayHaveApplied(error)) {
      return hint
    }
    return hint === undefined ? MAY_HAVE_APPLIED : `${MAY_HAVE_APPLIED} ${hint}`
  }

  private static commandErrorOf(
    error: unknown,
    redaction: Redaction,
    refusal: Refusal,
  ): RuntimeError {
    if (ErrorTranslation.isArgument(error) || ErrorTranslation.isRefused(error, refusal)) {
      const message = error instanceof Error ? error.message : String(error)
      return new RuntimeError("rejected", ErrorTranslation.shown(message, redaction), {
        cause: error,
        ...Present.fields({ hint: EngineRequestError.hintOf(error) }),
      })
    }
    if (!RuntimeError.is(error)) {
      const hint = ErrorTranslation.hintOf(error, refusal)
      return ErrorTranslation.runtimeErrorOf(error, redaction, hint)
    }
    return new RuntimeError(error.failure, redaction.applyTo(error.message), {
      cause: error,
      ...Present.fields({ hint: error.hint }),
    })
  }

  private static shown(message: string, redaction: Redaction): string {
    return EngineTexts.cut(redaction.applyTo(message))
  }
}
