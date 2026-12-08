/**
 * Camunda 8's Orchestration Cluster REST API as c8-core's transport port over the CLI's own wire:
 * every request goes out through `send` of the CLI's client, so the auth provider's credential,
 * the extra headers (-H, PULSE_CLI_HEADERS, the profile), --timeout, the --verbose trace and the
 * masking of the request's secrets apply, and a request that gets no answer fails in the CLI's
 * words and code. Every request reads: a search is a POST that reads, and nothing writes. An answer
 * is read as JSON losslessly, an integer beyond 2^53 kept as a string, as c8-core reads a key. An
 * error answer fails as the CLI's error of its status (answers.ts); `failure` copies the fields of
 * each failure for c8-core, which decides its kind (C8Failures).
 */

import type { CamundaFailure, CamundaTokenFailure, CamundaTransport } from "@miragon/pulse-c8-core"
import { decodeText, HttpFailure, parseJson } from "@miragon/pulse-http"
import { TokenFailure } from "@miragon/pulse-http/oauth"
import { PulseCliError } from "../../errors.js"
import { type Client, send } from "../../http/client.js"
import type { HttpRequest, HttpResponse } from "../../http/types.js"
import { joinUrl, type Target } from "../../operation/request.js"
import { mergeHeaders } from "../../util.js"
import { answerError, ClusterAnswerError } from "./answers.js"

const JSON_TYPE = "application/json"
/** A diagram's XML, or the problem the cluster states as JSON. */
const XML_TYPES = "text/xml, application/json"

/** The cluster's transport, and the request a read of `path` sends, as `--dry-run` shows it. */
export interface ClusterTransport extends CamundaTransport {
  request(method: "GET" | "POST", path: string): HttpRequest
}

/** A 2xx answer that holds no JSON: an answer of another shape than the API's. */
export class UnreadableAnswerError extends PulseCliError {
  constructor(request: HttpRequest, cause: unknown) {
    super(
      "CONFIG",
      `The answer to ${request.method} ${request.url} is no JSON`,
      {
        request: { method: request.method, url: request.url },
        hint: "Check that the URL (--url, PULSE_CLI_URL or the profile url) is the REST root of the cluster, which ends in /v2.",
      },
      cause,
    )
  }
}

/**
 * The fields of a token request of the client credentials grant that gave no token: its code is
 * safe as the package makes it, reduced to a code's characters. The CLI caps no answer.
 */
function tokenFields(failure: TokenFailure): CamundaTokenFailure {
  const { kind, status, code, problem, holdMs } = failure
  return { kind: "token", trouble: kind, status, code, problem, holdMs, capBytes: undefined }
}

/** The fields c8-core reads of a failure of this wire; undefined for any other error. */
export function failureOf(error: unknown): CamundaFailure | undefined {
  if (error instanceof ClusterAnswerError) return error.fields
  if (error instanceof UnreadableAnswerError) {
    return { kind: "transport", reason: "invalid-answer", code: undefined }
  }
  const cause = error instanceof PulseCliError ? error.cause : undefined
  if (cause instanceof TokenFailure) return tokenFields(cause)
  if (!(cause instanceof HttpFailure)) return undefined
  if (cause.reason === "redirect") {
    return {
      kind: "answered",
      status: cause.status ?? 0,
      title: undefined,
      detail: undefined,
      redirect: true,
    }
  }
  return { kind: "transport", reason: cause.reason, code: cause.code }
}

/** Sends `request` and resolves to its answer from 200 to 399; an error answer fails. */
async function answered(request: HttpRequest, client: Client): Promise<HttpResponse> {
  const response = await send(request, client)
  if (response.status >= 400) throw answerError(response, request, client.auth)
  return response
}

/** The JSON of `request`'s answer, an integer beyond 2^53 as a string. */
async function jsonOf(request: HttpRequest, client: Client): Promise<unknown> {
  const response = await answered(request, client)
  try {
    return parseJson(decodeText(response), "string")
  } catch (error) {
    throw new UnreadableAnswerError(request, error)
  }
}

/**
 * The read of `path` at the cluster `target`, as the transport sends it: a search with its body.
 */
export function clusterRequest(
  target: Target,
  method: "GET" | "POST",
  path: string,
  { accept = JSON_TYPE, body }: { readonly accept?: string; readonly body?: unknown } = {},
): HttpRequest {
  const request: HttpRequest = {
    method,
    url: joinUrl(target.baseUrl, path),
    intent: "read",
    headers: mergeHeaders(
      { Accept: accept, ...(method === "POST" ? { "Content-Type": JSON_TYPE } : {}) },
      target.headers,
    ),
  }
  return body === undefined ? request : { ...request, body: JSON.stringify(body) }
}

/** The transport of the cluster at `target` over `client`: reads only. */
export function clusterTransport(target: Target, client: Client): ClusterTransport {
  return {
    request: (method, path) => clusterRequest(target, method, path),
    get: (path) => jsonOf(clusterRequest(target, "GET", path), client),
    post: (path, body) => jsonOf(clusterRequest(target, "POST", path, { body }), client),
    text: async (path) =>
      decodeText(
        await answered(clusterRequest(target, "GET", path, { accept: XML_TYPES }), client),
      ),
    failure: failureOf,
  }
}
