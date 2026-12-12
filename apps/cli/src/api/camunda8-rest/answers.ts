/**
 * An error answer of a cluster as the CLI's error: the code of its status as on the Camunda 7 REST
 * API (401 UNAUTHORIZED and 403 FORBIDDEN exit 4, 404 NOT_FOUND 5, any other 4xx 6, 5xx 7),
 * `HTTP <status> <text>: <detail>` with what the answer states (an RFC 9457 problem's detail) cut
 * after 500 characters, and the hint of a refused sign-in. The answer reaches it with the
 * request's secrets masked (@miragon/pulse-http); the problem's title and detail stay as `fields`
 * for c8-core, which words what holds on every surface (the /v2 root of a 404, a cluster without
 * secondary storage).
 */

import type { CamundaAnsweredFailure } from "@miragon/pulse-c8-core"
import { clipText, decodeText, mediaTypeOf, parseJson, problemOf } from "@miragon/pulse-http"
import type { AuthProvider } from "../../auth/types.js"
import { type ErrorCode, type ErrorDetails, PulseCliError } from "../../errors.js"
import { errorCodeForStatus } from "../../http/errors.js"
import type { HttpRequest, HttpResponse } from "../../http/types.js"
import { compact, isRecord } from "../../util.js"

/** Longest excerpt of a cluster's detail that is kept. */
const MAX_DETAIL_LENGTH = 500

const UNAUTHENTICATED =
  "Sign in with Basic auth (--auth basic --auth-user <name> with the password piped into --auth-password-stdin, or PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD), with a person's login (PULSE_CLI_AUTH=oauth with PULSE_CLI_OAUTH_ISSUER and PULSE_CLI_OAUTH_CLIENT_ID, after `pulse auth login` in a terminal), with a token of the cluster's identity provider (--auth bearer with PULSE_CLI_TOKEN, PULSE_CLI_TOKEN_COMMAND or --auth-token-stdin), or with the client credentials of an API client (--auth clientCredentials with PULSE_CLI_OAUTH_TOKEN_ENDPOINT, PULSE_CLI_OAUTH_CLIENT_ID and PULSE_CLI_OAUTH_CLIENT_SECRET)."
const REJECTED =
  "The cluster rejected the Authorization header of -H, PULSE_CLI_HEADERS or the profile headers (`pulse config show` shows which): check the token."
const FORBIDDEN =
  "The cluster knows the client, but the client lacks the authorization for this read: grant it the read of the cluster's resources."
const SERVER = "The cluster could not answer the read; the message says why."

/** An error answer of the cluster, with the fields c8-core reads of it. */
export class ClusterAnswerError extends PulseCliError {
  constructor(
    code: ErrorCode,
    message: string,
    details: ErrorDetails,
    readonly fields: CamundaAnsweredFailure,
  ) {
    super(code, message, details)
  }
}

/** The `title` of an RFC 9457 problem the answer states as JSON. */
function titleOf(response: HttpResponse): string | undefined {
  if (!mediaTypeOf(response.contentType).includes("json")) return undefined
  try {
    const parsed = parseJson(decodeText(response), "string")
    const title = isRecord(parsed) ? parsed.title : undefined
    return typeof title === "string" && title.trim() !== "" ? title : undefined
  } catch {
    return undefined
  }
}

/**
 * What an error answer states, read as the transport reads every answer (`problemOf`): a
 * problem's detail, an exception's type and message, a plain text; an HTML page states nothing.
 */
function detailOf(response: HttpResponse): string | undefined {
  const { type, message } = problemOf(response)
  const stated = [type, message].filter(Boolean).join(": ")
  return stated === "" ? undefined : stated
}

/** A detail cut after 500 characters, its line breaks kept. */
const excerpt = (detail: string): string =>
  detail.length > MAX_DETAIL_LENGTH ? `${detail.slice(0, MAX_DETAIL_LENGTH)}…` : detail

/** The hint of a 401 when the provider has none: whose credentials, a header, or none at all. */
function unauthorizedHint(request: HttpRequest, auth: AuthProvider): string {
  const { principal, off } = auth
  if (principal !== undefined) {
    return `The cluster rejected the credentials of user ${principal.user} (source: ${principal.source}). Check the username and the password; \`pulse config show\` shows where each comes from.`
  }
  const sent = Object.keys(request.headers).some((name) => name.toLowerCase() === "authorization")
  if (sent) return REJECTED
  return `The cluster requires authentication and pulse sent no credentials${off === undefined ? "" : `: ${off}`}. ${UNAUTHENTICATED}`
}

/** The hint of a refused sign-in (401, 403): the provider's own first, its note behind. */
function signInHint(status: 401 | 403, request: HttpRequest, auth: AuthProvider): string {
  const own = auth.rejectedHint?.(status)
  const hint = own ?? (status === 403 ? FORBIDDEN : unauthorizedHint(request, auth))
  return auth.note === undefined ? hint : `${hint} ${auth.note}`
}

/** The hint of an error answer by its status; a 404's is c8-core's, which knows the /v2 root. */
function hintOf(status: number, request: HttpRequest, auth: AuthProvider): string | undefined {
  if (status === 401 || status === 403) return signInHint(status, request, auth)
  return status >= 500 ? SERVER : undefined
}

/** The error of the answer `response` gave to `request`, from status 400 on. */
export function answerError(
  response: HttpResponse,
  request: HttpRequest,
  auth: AuthProvider,
): ClusterAnswerError {
  const { status, statusText } = response
  const title = titleOf(response)
  const detail = detailOf(response)
  const summary = `HTTP ${String(status)}${statusText === "" ? "" : ` ${statusText}`}`
  const shown = detail === undefined ? undefined : excerpt(detail)
  const details: ErrorDetails = {
    status,
    request: { method: request.method, url: request.url },
    ...compact({ hint: hintOf(status, request, auth), engineMessage: shown }),
  }
  const fields: CamundaAnsweredFailure = {
    kind: "answered",
    status,
    title: title === undefined ? undefined : clipText(title),
    detail: detail === undefined ? undefined : clipText(detail),
    redirect: false,
  }
  const message = shown === undefined ? summary : `${summary}: ${shown}`
  return new ClusterAnswerError(errorCodeForStatus(status), message, details, fields)
}
