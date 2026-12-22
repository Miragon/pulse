import { type EngineFailure, isMissing, isOutcomeUnknown } from "@miragon/pulse-c7-core"

export type EngineRequestFailure =
  | "refused"
  | "readOnly"
  | "unusable"
  | "unanswered"
  | "answered"
  | "tokenRefused"
  | "tokenForbidden"
  | "tokenLimited"

export type TokenRequestFailure = Exclude<EngineRequestFailure, "refused" | "readOnly" | "answered">

export interface EngineRequestDetails {
  readonly engineType?: string
  readonly hint?: string
  readonly mayHaveApplied?: boolean
  readonly cause?: unknown
}

const RESOURCE_GONE = "NullValueException"

export class EngineRequestError extends Error {
  override readonly name = "EngineRequestError"
  readonly engineType: string | undefined
  readonly hint: string | undefined
  readonly mayHaveApplied: boolean

  private constructor(
    message: string,
    readonly failure: EngineRequestFailure,
    readonly status: number | undefined,
    details: EngineRequestDetails,
  ) {
    super(message, details.cause === undefined ? {} : { cause: details.cause })
    this.engineType = details.engineType
    this.hint = details.hint
    this.mayHaveApplied = details.mayHaveApplied === true
  }

  static refused(message: string, details: EngineRequestDetails = {}): EngineRequestError {
    return new EngineRequestError(message, "refused", undefined, details)
  }

  static readOnly(message: string, details: EngineRequestDetails = {}): EngineRequestError {
    return new EngineRequestError(message, "readOnly", undefined, details)
  }

  static unusable(message: string, details: EngineRequestDetails = {}): EngineRequestError {
    return new EngineRequestError(message, "unusable", undefined, details)
  }

  static unanswered(message: string, details: EngineRequestDetails = {}): EngineRequestError {
    return new EngineRequestError(message, "unanswered", undefined, details)
  }

  static token(
    failure: TokenRequestFailure,
    message: string,
    details: EngineRequestDetails = {},
  ): EngineRequestError {
    return new EngineRequestError(message, failure, undefined, details)
  }

  static answered(
    status: number,
    message: string,
    details: EngineRequestDetails = {},
  ): EngineRequestError {
    return new EngineRequestError(message, "answered", status, details)
  }

  static statusOf(error: unknown): number | undefined {
    return error instanceof EngineRequestError ? error.status : undefined
  }

  static hintOf(error: unknown): string | undefined {
    return error instanceof EngineRequestError ? error.hint : undefined
  }

  static namesNoException(error: unknown): boolean {
    return (
      error instanceof EngineRequestError && isOutcomeUnknown(EngineRequestError.answerOf(error))
    )
  }

  static isMissingResource(error: unknown): boolean {
    if (!(error instanceof EngineRequestError)) {
      return false
    }
    const gone = error.status === 500 && error.engineType === RESOURCE_GONE
    return error.failure === "refused" || isMissing(EngineRequestError.answerOf(error)) || gone
  }

  private static answerOf(error: EngineRequestError): EngineFailure | undefined {
    if (error.status === undefined) {
      return undefined
    }
    return error.engineType === undefined
      ? { status: error.status }
      : { status: error.status, engineType: error.engineType }
  }
}
