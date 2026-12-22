export interface UnexpectedAnswerDetails {
  readonly mayHaveApplied?: boolean
  readonly cause?: unknown
}

export class UnexpectedAnswerError extends Error {
  override readonly name = "UnexpectedAnswerError"
  readonly mayHaveApplied: boolean

  constructor(message: string, details: UnexpectedAnswerDetails = {}) {
    super(message, details.cause === undefined ? {} : { cause: details.cause })
    this.mayHaveApplied = details.mayHaveApplied === true
  }
}
