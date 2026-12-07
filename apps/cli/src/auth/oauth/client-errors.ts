/**
 * How the CLI words a token request of the client credentials grant that gave no token, with the
 * codes of token.ts's requests (owner decision F130) and of c8-core's kinds: no answer NETWORK or
 * TIMEOUT (exit 8), a 429, 408 or 425 RETRY_LATER (8), a 5xx HTTP_SERVER_ERROR (7), a refused
 * client UNAUTHORIZED (4), a 403 FORBIDDEN (4), a refused scope or grant, a redirect and any other
 * answer CONFIG (3). Every hint says when the endpoint is asked again (the hold of
 * client-store.ts, a day at most), and the error of a run the hold refused says that nothing was
 * sent. Messages show the answer's `error` reduced to a code's characters and its sanitized
 * `error_description`, which the hold keeps alike, never a secret.
 */

import type { TokenFailure } from "@miragon/pulse-http/oauth"
import { ENV } from "../../config/types.js"
import type { ClientCredentialsConfig } from "../../config/types.js"
import { type ErrorCode, PulseCliError } from "../../errors.js"
import { heldFor } from "./client-store.js"
import { iso, owner } from "./errors.js"
import {
  type Endpoint,
  isUnanswered,
  sanitize,
  shownUrl,
  statusLine,
  statusOfFailure,
  unreachable,
} from "./http.js"
import { answerError } from "./token.js"

/** Where the client's token endpoint and secret come from, for hints. */
function sourcesOf(config: ClientCredentialsConfig) {
  const profile = owner(config.profile)
  const { tokenEndpoint, clientSecret } = config.sources
  return {
    endpoint: tokenEndpoint === "env" ? ENV.oauthTokenEndpoint : `auth.tokenEndpoint of ${profile}`,
    secret:
      clientSecret === "env"
        ? ENV.oauthClientSecret
        : `auth.clientSecretEnv or auth.clientSecret of ${profile}`,
  }
}

/** The token endpoint and where it is configured, for the words of an unanswered request. */
function endpointOf(config: ClientCredentialsConfig): Endpoint {
  return { url: config.tokenEndpoint, source: sourcesOf(config).endpoint }
}

/** ` (code: description)` of a refusal, the description sanitized; empty without a code. */
function detailOf(failure: TokenFailure): string {
  const { code, description } = failure
  if (code === undefined) return ""
  const shown = description === undefined ? "" : sanitize(description)
  return ` (${code}${shown === "" ? "" : `: ${shown}`})`
}

interface Words {
  readonly code: ErrorCode
  readonly message: string
  readonly hint: string
}

function refusalWords(failure: TokenFailure, config: ClientCredentialsConfig): Words | undefined {
  const { clientId } = config
  const detail = detailOf(failure)
  switch (failure.kind) {
    case "client":
      return {
        code: "UNAUTHORIZED",
        message: `The token endpoint refused client ${clientId}${detail}`,
        hint: `Check the client id and its secret (${sourcesOf(config).secret}), and that the client may use the client credentials grant.`,
      }
    case "forbidden":
      return {
        code: "FORBIDDEN",
        message: `The token endpoint gives client ${clientId} no token: ${statusLine(statusOfFailure(failure))}${detail}`,
        hint: "Check that the client may use the client credentials grant at this endpoint.",
      }
    case "scope":
    case "grant":
      return {
        code: "CONFIG",
        message: `The token endpoint refused what client ${clientId} asks for${detail}`,
        hint: `Check the audience and the scopes (auth.audience and auth.scopes of the profile, ${ENV.oauthAudience}, ${ENV.oauthScopes}).`,
      }
    default:
      return undefined
  }
}

function passingWords(failure: TokenFailure): Words | undefined {
  const status = statusLine(statusOfFailure(failure))
  if (Number(failure.status) >= 500) {
    return {
      code: "HTTP_SERVER_ERROR",
      message: `The authorization server failed: ${status}`,
      hint: "Retry later.",
    }
  }
  if (failure.kind !== "rate-limited" && failure.kind !== "unavailable") return undefined
  const what = failure.kind === "rate-limited" ? "limits the requests" : "cannot answer now"
  return {
    code: "RETRY_LATER",
    message: `The authorization server ${what}: ${status}`,
    hint: "Retry later.",
  }
}

function otherWords(failure: TokenFailure, config: ClientCredentialsConfig): Words {
  const redirect = failure.kind === "redirect" ? " (pulse follows no redirects)" : ""
  return {
    code: "CONFIG",
    message: `Unexpected answer from ${shownUrl(config.tokenEndpoint)}: ${statusLine(statusOfFailure(failure))}${redirect}`,
    hint: `Check the token endpoint (${sourcesOf(config).endpoint}).`,
  }
}

/** The error of `failure` as a fresh answer would be worded. */
function answeredError(failure: TokenFailure, config: ClientCredentialsConfig, timeoutMs: number) {
  if (isUnanswered(failure)) return unreachable(failure, "POST", endpointOf(config), timeoutMs)
  if (failure.problem !== undefined) return answerError(failure)
  const words =
    passingWords(failure) ?? refusalWords(failure, config) ?? otherWords(failure, config)
  const status = failure.status === undefined ? {} : { status: failure.status }
  const request = { method: "POST", url: shownUrl(config.tokenEndpoint) }
  return new PulseCliError(words.code, words.message, { ...status, request, hint: words.hint })
}

/**
 * The CLI's error of a failed token request of the client credentials grant at `now`: its words,
 * when the endpoint is asked again, and for a failure the hold of an earlier request repeated
 * (`recordedAt`) that nothing was sent.
 */
export function clientTokenError(
  failure: TokenFailure,
  config: ClientCredentialsConfig,
  deps: { readonly now: () => number; readonly timeoutMs: number },
): PulseCliError {
  const { code, message, details } = answeredError(failure, config, deps.timeoutMs)
  const { recordedAt } = failure
  const held = recordedAt === undefined ? "" : `, held since ${iso(recordedAt)}: nothing was sent`
  const again = iso((recordedAt ?? deps.now()) + heldFor(failure))
  const hint = `${details.hint ?? ""} pulse asks the token endpoint again from ${again}, in every run of this client; \`pulse auth logout\` ends the wait now.`
  return new PulseCliError(code, `${message}${held}`, { ...details, hint: hint.trim() }, failure)
}
