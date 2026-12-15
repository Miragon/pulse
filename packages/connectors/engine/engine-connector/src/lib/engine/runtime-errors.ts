/**
 * The engine contract's failure of an engine call over the MCP server's SDK wire, for the runtime
 * a dialect's reads run through (`runtimeOf`, engine-runtime.ts): the connector's
 * `EngineRequestError` (engine-error.ts) onto engine-core's `RuntimeError`, the message as the
 * model reads it. An HTTP status reads as the C7 adapter's `ErrorTranslation` reads its wire's.
 * And the caller's cancellation behind a failed read, on the SDK wire and on Camunda 8's, and a
 * failed read of the contract as a feed's tool error, a cluster's past its cap under a code of its
 * own where a page acts on it.
 */

import { C8Failures, C8WriteError } from "@miragon/pulse-c8-core"
import { RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"
import { HttpFailure } from "@miragon/pulse-http"
import { EngineRequestError, type EngineFailureKind } from "./engine-error.js"

/** The failure of an engine's error answer, as the C7 adapter reads a status. */
function failureOfStatus(status: number): RuntimeFailure {
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  return status < 400 || status === 404 ? "misconfigured" : "engineFailure"
}

/**
 * A call of the kind "connection": the transport's broken connection and a success that is no
 * valid JSON (its `invalid-answer`, which engine-error.ts words "connection" too) share it, so the
 * cause tells them apart. An answer the server cannot read is an unexpected response; every other
 * broken connection never reached an answer and is unreachable.
 */
function failureOfConnection(error: EngineRequestError): RuntimeFailure {
  return error.cause instanceof HttpFailure && error.cause.reason === "invalid-answer"
    ? "unexpectedResponse"
    : "unreachable"
}

/** The failure of every kind without a status or a cause to read. */
const FAILURE_OF_KIND: Readonly<
  Record<Exclude<EngineFailureKind, "http" | "connection">, RuntimeFailure>
> = {
  unreachable: "unreachable",
  tls: "unreachable",
  timeout: "unreachable",
  cancelled: "unreachable",
  "too-large": "unexpectedResponse",
  refused: "misconfigured",
}

function failureOf(error: EngineRequestError): RuntimeFailure {
  if (error.kind === "http") {
    return error.httpStatus === undefined ? "unexpectedResponse" : failureOfStatus(error.httpStatus)
  }
  if (error.kind === "connection") return failureOfConnection(error)
  return FAILURE_OF_KIND[error.kind]
}

/**
 * The `failureOf` of `C7Runtime.over(port, { failureOf })` on the connector's port: an
 * `EngineRequestError` by its kind, its status or its cause, any other error (a route the table
 * lacks, say) as an unexpected response; the message is the error's own.
 */
export function runtimeErrorOf(error: unknown): RuntimeError {
  if (error instanceof EngineRequestError) {
    return new RuntimeError(failureOf(error), error.message, { cause: error })
  }
  const message = error instanceof Error ? error.message : String(error)
  return new RuntimeError("unexpectedResponse", message, { cause: error })
}

/**
 * The caller's cancellation behind a failed read, on either wire the server reads: the SDK's
 * `EngineRequestError` of kind "cancelled" (Camunda 7, also inside the `RuntimeError` C7Runtime
 * wraps it in), or a `RuntimeError` whose cause is the transport's `HttpFailure` of reason
 * "cancelled" (Camunda 8's wire rejects with the transport's failure as it is). Undefined for any
 * other failure.
 */
export function cancellationOf(error: unknown): Error | undefined {
  const cause = RuntimeError.is(error) ? error.cause : error
  if (cause instanceof EngineRequestError) return cause.kind === "cancelled" ? cause : undefined
  if (!(cause instanceof HttpFailure) || cause.reason !== "cancelled") return undefined
  return RuntimeError.is(error) ? error : cause
}

/**
 * The code the web app's engine screen feed leads a cluster's read past c8-core's cap with (more
 * than 10,000 processes with running instances, `PastTheCapError`), in place of the contract's
 * `unexpectedResponse`: the page reads it and then shows the verdict feed's verdict, which judges
 * past the cap (owner decision B of #941). The model's tools keep the contract's failure, which
 * every surface's error-path goldens hold alike.
 */
const PAST_THE_CAP = "PAST_THE_CAP"

/**
 * A failed read or write of the engine contract as a tool error: its failure as its code, or the
 * code of a cluster's read past its cap where a feed names it so (`pastTheCapToolError`).
 */
class ContractToolError extends Error {
  readonly code: RuntimeFailure | typeof PAST_THE_CAP
  /** A write Pulse refused before sending it, which its audit line calls `refused`. */
  readonly refusedBeforeSending: boolean

  constructor(
    error: RuntimeError,
    refusedBeforeSending: boolean,
    code: RuntimeFailure | typeof PAST_THE_CAP = error.failure,
  ) {
    const { message, hint } = error
    super(hint === undefined ? message : `${message} ${hint}`, { cause: error })
    this.name = "ContractToolError"
    this.code = code
    this.refusedBeforeSending = refusedBeforeSending
  }
}

/**
 * A failed read or write through the engine contract as the tool error of a feed or a tool
 * (widget-shell's `withToolErrors` prints a `code` before the message): a `RuntimeError`'s failure
 * as the code, its hint after its message (what to do about a Camunda 8 cluster's refusal, the
 * REST root that ends in /v2 say), as a board's failed engine states both (board-data.ts); any
 * other error as it is. `refused`: a write Pulse refused before sending it (write-audit.ts).
 */
export function contractToolError(error: unknown, refused = false): unknown {
  return RuntimeError.is(error) ? new ContractToolError(error, refused) : error
}

/**
 * A cluster's read past c8-core's cap as the tool error of the feed a page acts on it in (the web
 * app's engine screen feed): the contract's message and hint after the code {@link PAST_THE_CAP};
 * any other error as it is, which `contractToolError` then says.
 */
export function pastTheCapToolError(error: unknown): unknown {
  return RuntimeError.is(error) && C8Failures.pastTheCap(error)
    ? new ContractToolError(error, false, PAST_THE_CAP)
    : error
}

/**
 * A cluster's write c8-core refused before sending it: one its connection cannot send, or one it
 * decided on what it read alone (an incident not open, or of no job without retries), which
 * carries no answer as its cause.
 */
function refusedByC8Core(error: unknown): boolean {
  if (!(error instanceof C8WriteError) || error.mayHaveApplied) return false
  return error.failure === "unsupported" || error.cause === undefined
}

/** A failed write of a cluster through c8-core as its tool error, refused where none left. */
export function clusterWriteError(error: unknown): unknown {
  return contractToolError(error, refusedByC8Core(error))
}

/** Whether `error` is a write the engine contract's tool error says Pulse refused before sending. */
export function refusedContractWrite(error: unknown): boolean {
  return error instanceof ContractToolError && error.refusedBeforeSending
}
