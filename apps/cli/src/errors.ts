/** Error type and exit codes shared by all layers. */

export const EXIT_CODES = {
  ok: 0,
  internal: 1,
  usage: 2,
  config: 3,
  auth: 4,
  notFound: 5,
  client: 6,
  server: 7,
  network: 8,
  /** Every request succeeded, but the process did not reach the expected state. */
  outcome: 9,
} as const

export type ErrorCode =
  | "USAGE"
  | "CONFIG"
  | "DIALECT_NOT_SERVED"
  | "READ_ONLY"
  | "CONFIRMATION_REQUIRED"
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "LOGIN_REQUIRED"
  | "LOGIN_FAILED"
  | "TOKEN_EXPIRED"
  | "NOT_FOUND"
  | "HTTP_CLIENT_ERROR"
  | "HTTP_SERVER_ERROR"
  | "HTTP_REDIRECT"
  | "NETWORK"
  | "TIMEOUT"
  | "RETRY_LATER"
  | "INTERNAL"
  | "WAIT_TIMEOUT"
  | "INCIDENT"
  | "INSTANCE_ENDED"
  | "JOB_FAILED"
  | "CHECK_FAILED"

const EXIT_CODE_BY_ERROR: Readonly<Record<ErrorCode, number>> = {
  USAGE: EXIT_CODES.usage,
  CONFIG: EXIT_CODES.config,
  // the engine of the run speaks an API dialect the command does not serve (src/cli/dialects.ts)
  DIALECT_NOT_SERVED: EXIT_CODES.config,
  READ_ONLY: EXIT_CODES.usage,
  CONFIRMATION_REQUIRED: EXIT_CODES.usage,
  VALIDATION: EXIT_CODES.usage,
  UNAUTHORIZED: EXIT_CODES.auth,
  FORBIDDEN: EXIT_CODES.auth,
  // a person must run `pulse auth login` (agents cannot), or that login failed
  LOGIN_REQUIRED: EXIT_CODES.auth,
  LOGIN_FAILED: EXIT_CODES.auth,
  // a bearer token from elsewhere (JWT) expired; pulse never refreshes those
  TOKEN_EXPIRED: EXIT_CODES.auth,
  NOT_FOUND: EXIT_CODES.notFound,
  HTTP_CLIENT_ERROR: EXIT_CODES.client,
  HTTP_SERVER_ERROR: EXIT_CODES.server,
  // the URL (or the credentials) of the configuration are wrong, see redirectError
  HTTP_REDIRECT: EXIT_CODES.config,
  NETWORK: EXIT_CODES.network,
  TIMEOUT: EXIT_CODES.network,
  // the authorization server asks to be asked later (429, 408, 425): it passes, like a timeout
  RETRY_LATER: EXIT_CODES.network,
  INTERNAL: EXIT_CODES.internal,
  WAIT_TIMEOUT: EXIT_CODES.outcome,
  INCIDENT: EXIT_CODES.outcome,
  INSTANCE_ENDED: EXIT_CODES.outcome,
  JOB_FAILED: EXIT_CODES.outcome,
  CHECK_FAILED: EXIT_CODES.outcome,
}

export interface ErrorDetails {
  readonly hint?: string
  readonly status?: number
  /**
   * The request was a write and its outcome is unknown: no answer came, or one that is not the
   * engine's own. Read the state before it goes out again. Absent otherwise.
   */
  readonly mayHaveApplied?: true
  /** Exception class reported by the engine, e.g. `InvalidRequestException`. */
  readonly engineType?: string
  readonly engineMessage?: string
  readonly engineCode?: number
  readonly request?: { readonly method: string; readonly url: string }
  /** Extra structured data from the engine error (validation reports and similar). */
  readonly data?: unknown
}

export class PulseCliError extends Error {
  readonly code: ErrorCode
  readonly details: ErrorDetails

  constructor(code: ErrorCode, message: string, details: ErrorDetails = {}, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = "PulseCliError"
    this.code = code
    this.details = details
  }

  get exitCode(): number {
    return EXIT_CODE_BY_ERROR[this.code]
  }
}

export function usageError(message: string, hint?: string): PulseCliError {
  return new PulseCliError("USAGE", message, hint === undefined ? {} : { hint })
}
