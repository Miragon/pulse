/**
 * A failed read of a cluster as the CLI reports it. c8-core decides the kind of each failure
 * (C8Failures, from the fields transport.ts copies) and builds its error from the CLI's words
 * (`wordsOf`), adding what holds on every surface: the /v2 root of a 404 that names no missing
 * resource, the words of a cluster without secondary storage. The CLI keeps the code its own wire
 * gave the failure, so it exits as on Camunda 7: NETWORK and TIMEOUT 8, HTTP_REDIRECT 3,
 * UNAUTHORIZED and FORBIDDEN 4, NOT_FOUND 5, any other 4xx 6, 5xx 7. c8-core's own cases are
 * CONFIG, exit 3: a cluster below 8.9, an answer of another shape, a read past the 10,000 rows
 * c8-core reads at once, and a 403 it reads as a cluster without secondary storage
 * (`misconfigured`, not `forbidden`). A token request of client credentials that gave no token
 * keeps the code of its words (src/auth/oauth/client-errors.ts, owner decision F130).
 */

import { type C8Words, type C8WordsOf, UnexpectedAnswerError } from "@miragon/pulse-c8-core"
import { RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"
import { type ErrorCode, PulseCliError } from "../../errors.js"
import { ClusterAnswerError } from "./answers.js"

const ROOT_HINT =
  "Check that the URL (--url, PULSE_CLI_URL or the profile url) is the REST root of an Orchestration Cluster, which ends in /v2."
const FLOOR_HINT =
  "pulse reads Camunda 8.9 and newer: point the URL (--url, PULSE_CLI_URL or the profile url) at such a cluster."

/**
 * The words of an error of the CLI's wire: its message and hint, but no hint of its own where
 * c8-core reads an answer as a misconfiguration (a 404 at the wrong root, a cluster without
 * secondary storage), whose hint is c8-core's.
 */
function wireWords(error: PulseCliError, kind: RuntimeFailure): C8Words {
  const own = kind === "misconfigured" && error instanceof ClusterAnswerError
  return { message: error.message, hint: own ? undefined : error.details.hint }
}

/**
 * The CLI's words of a failure of a cluster read, for `C8Runtime.over(transport, { wordsOf })`:
 * the wire's, an answer c8-core cannot read, else c8-core's own sentence (a cluster below the
 * version floor, the only failure of no wire it reads as `misconfigured`; a read past the cap).
 */
export const wordsOf: C8WordsOf = (error, kind) => {
  if (error instanceof PulseCliError) return wireWords(error, kind)
  if (error instanceof UnexpectedAnswerError) {
    return {
      message: `The cluster's answer is not what pulse reads: ${error.message}`,
      hint: ROOT_HINT,
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return kind === "misconfigured" ? { message, hint: FLOOR_HINT } : { message }
}

/** The code of a failed read: its wire's, else c8-core's own case (CONFIG). */
function codeOf(error: RuntimeError): ErrorCode {
  const wire = error.cause
  if (!(wire instanceof PulseCliError)) return "CONFIG"
  return wire.code === "FORBIDDEN" && error.failure !== "forbidden" ? "CONFIG" : wire.code
}

/**
 * The CLI's error of a failed read of a cluster: c8-core's message and hint (the CLI's words, or
 * c8-core's own), the wire's details (status, request, the cluster's message) and code, or CONFIG
 * for c8-core's own cases. Anything that is no failure of a read passes as it is.
 */
export function clusterError(error: unknown): unknown {
  if (!RuntimeError.is(error)) return error
  const wire = error.cause instanceof PulseCliError ? error.cause.details : {}
  const hint = error.hint ?? wire.hint
  const details = { ...wire, ...(hint === undefined ? {} : { hint }) }
  return new PulseCliError(codeOf(error), error.message, details, error)
}
