import { RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"

export interface C8WriteErrorOptions {
  readonly mayHaveApplied: boolean
  readonly hint?: string
  readonly cause?: unknown
}

export class C8WriteError extends RuntimeError {
  readonly mayHaveApplied: boolean

  constructor(failure: RuntimeFailure, message: string, options: C8WriteErrorOptions) {
    const { mayHaveApplied, ...rest } = options
    super(failure, message, rest)
    this.mayHaveApplied = mayHaveApplied
  }
}
