/**
 * Maps HTTP error responses (and the engine's ExceptionDto) to PulseCliError with hints. The
 * answers come from @miragon/pulse-http with the request's secrets masked; the engine's message is
 * cut here, so a stack trace in it never floods the output.
 */

import { isOutcomeUnknown, isUnknownEndpoint } from "@miragon/pulse-c7-core"
import { decodeText, type Intent, mediaTypeOf, parseJson, statusTextOf } from "@miragon/pulse-http"
import type { Principal } from "../auth/types.js"
import { type ErrorCode, PulseCliError } from "../errors.js"
import { compact, isRecord } from "../util.js"
import type { HttpResponse } from "./types.js"

interface EngineError {
  readonly type?: string
  readonly message?: string
  readonly code?: number
  readonly data?: Record<string, unknown>
}

/** The body as JSON, integers beyond 2^53 kept as BigInts; undefined when it does not parse. */
function jsonOf(response: HttpResponse): unknown {
  try {
    return parseJson(decodeText(response), "bigint")
  } catch {
    return undefined
  }
}

/** Longest excerpt of an engine's message that is kept. */
const MAX_MESSAGE_LENGTH = 500

/** An engine's message, cut after 500 characters. */
function excerpt(message: string): string {
  return message.length > MAX_MESSAGE_LENGTH ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…` : message
}

/**
 * A plain text error body as the message, shortened: the REST API answers body deserialization
 * errors with Jackson's explanation as text/plain. HTML error pages of servlet containers and
 * proxies are left out; their status line says enough.
 */
function textError(response: HttpResponse): EngineError | undefined {
  const type = mediaTypeOf(response.contentType)
  if (!type.startsWith("text/") || type === "text/html") return undefined
  const text = decodeText(response).trim()
  return text === "" ? undefined : { message: excerpt(text) }
}

/**
 * Reads the engine's ExceptionDto (`type`, `message`, `code` and further details) from a JSON body,
 * or the message of a plain text body; a message is cut after 500 characters either way.
 */
export function parseEngineError(response: HttpResponse): EngineError | undefined {
  if (!mediaTypeOf(response.contentType).includes("json")) return textError(response)
  const parsed = jsonOf(response)
  if (!isRecord(parsed)) return undefined
  const { type, message, code, ...data } = parsed
  return compact({
    type: typeof type === "string" ? type : undefined,
    message: typeof message === "string" ? excerpt(message) : undefined,
    code: typeof code === "number" ? code : undefined,
    data: Object.keys(data).length > 0 ? data : undefined,
  })
}

export function errorCodeForStatus(status: number): ErrorCode {
  if (status === 401) return "UNAUTHORIZED"
  if (status === 403) return "FORBIDDEN"
  if (status === 404) return "NOT_FOUND"
  return status >= 500 ? "HTTP_SERVER_ERROR" : "HTTP_CLIENT_ERROR"
}

/**
 * True when a 404 comes from routing rather than from the engine: no ExceptionDto at all (a servlet
 * container or Spring Boot error page at the wrong root) or the JAX-RS `NotFoundException` the REST
 * API reports for unknown paths, by c7-core's rule. Missing resources are reported as
 * `InvalidRequestException`.
 */
function isRoutingMiss(engine: EngineError | undefined): boolean {
  return isUnknownEndpoint({ status: 404, ...compact({ engineType: engine?.type }) })
}

/**
 * The CLI command that sent a request, so that hints name concrete commands instead of
 * placeholders. `command` is `<group> <command>`, `listCommand` the group's `list` command if any.
 */
export interface CommandRef {
  readonly command: string
  readonly listCommand?: string
  /** The command only starts a batch, which does its work later. */
  readonly createsBatch?: true
}

/**
 * `job execute` answers 404 also for a job that ran and failed (the job stays, with one retry
 * less); only `No job found with id` means a missing job.
 */
const JOB_EXECUTE = "job execute"
const NO_JOB = "No job found with id"
const FAILED_JOB_HINT =
  "The job ran and failed; the engine reports failures of job execute as 404. See `pulse job get-stacktrace <id>` or `pulse retry --incident <incident-id> --now`."

function notFoundHint(ref: CommandRef | undefined, engine: EngineError | undefined): string {
  if (ref?.command === JOB_EXECUTE && engine?.message?.includes(NO_JOB) !== true) {
    return FAILED_JOB_HINT
  }
  if (ref === undefined) {
    return "Check the id or key. List existing resources with the `list` command of the group."
  }
  if (ref.listCommand === undefined) {
    return `Check the id or key; \`pulse describe ${ref.command}\` explains the arguments.`
  }
  return `Check the id or key. List the existing ones with \`pulse ${ref.listCommand}\`.`
}

/** Writes whose effect shows in the process instances, not in a list of their own group. */
const MOVES_INSTANCES =
  /^(?:condition|message|migration|modification|signal) |^process-definition (?:restart|start|submit-form)/
/** Writes to the variables of an instance or an execution, which the list of the group leaves out. */
const setsVariables = ({ command }: CommandRef): boolean =>
  command
    .split(" ")
    .slice(1)
    .some((word) => word.includes("variable"))

/**
 * The lists that show what a write changed, none where no list does. A batch shows in its own
 * lists alone until it has done its work, a finished one in the history.
 */
function stateCommands(ref: CommandRef | undefined): readonly string[] {
  if (ref === undefined) return []
  if (ref.createsBatch) return ["batch list", "historic-batch list"]
  if (setsVariables(ref)) return []
  if (MOVES_INSTANCES.test(ref.command)) return ["process-instance list"]
  return ref.listCommand === undefined ? [] : [ref.listCommand]
}

/**
 * What to do first about a write that may have been applied (`ErrorDetails.mayHaveApplied`): the
 * engine may commit it after its caller gave up, so a state read at once may be older than it.
 */
export function unknownOutcomeHint(ref: CommandRef | undefined): string {
  const commands = stateCommands(ref).map((command) => `\`pulse ${command}\``)
  const how = commands.length === 0 ? "" : `, e.g. with ${commands.join(" and ")}`
  return `Check the state before you send this write again${how}: it may have been applied. The engine may still be working on it, so an unchanged state proves nothing yet: check again later.`
}

/**
 * How the REST API reports an engine name it does not serve on an engine scoped path: Camunda 7
 * and Operaton answer 400 `No process engine available`, CIB seven 404 `Process engine x not
 * available`.
 */
const UNKNOWN_ENGINE = /^(?:No process engine|Process engine \S+ not) available$/

const HINTS = {
  unauthenticated:
    "Use Basic auth: --auth basic --auth-user <name> with the password piped into --auth-password-stdin, PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD, or a profile: `pulse config set <profile> --auth basic --auth-user <name> --auth-password-env <VAR>`. OAuth: `pulse config set <profile> --auth oauth --oauth-issuer <url> --oauth-client-id <id>`, then `pulse auth login --profile <profile>` in a terminal. A token from elsewhere (SSO tooling, a CI secret): --auth bearer with PULSE_CLI_TOKEN or --auth-token-stdin.",
  rejected:
    "The engine rejected the credentials of the Authorization header (from -H, PULSE_CLI_HEADERS or the profile headers; `pulse config show` shows which). Check user and password or the token.",
  403: "The user is authenticated but lacks the authorization for this operation.",
  server:
    "The engine could not process the request; the engine message says why. Camunda 7 engines also report rule violations (task already claimed, dependent instances, ...) as 500, so retrying unchanged rarely helps.",
  gateway: "The answer comes from a gateway or the web server, not from the engine.",
  engine:
    "The process engine named by --engine (or PULSE_CLI_ENGINE, or the profile setting engine) does not exist. Run `pulse ping` to list the engines of the REST API.",
  endpoint:
    "The endpoint does not exist. Check that the URL points to the REST API root, e.g. http://localhost:8080/engine-rest, and the engine name (--engine).",
  queryParam:
    "A query parameter has a value the engine cannot read, e.g. a number beyond the int32 range or a malformed date; the engine reports this as 404. Check the option values.",
} as const

/**
 * JAX-RS answers a query parameter it cannot convert (`maxResults=abc`) with 404 and this type.
 * Nothing is missing, so it is reported as a rejected request (exit 6), not as NOT_FOUND.
 */
const QUERY_PARAM_EXCEPTION = "QueryParamException"

/**
 * The request as far as the hints need it: `headers` tell whether an Authorization header was
 * sent, `principal` whose Basic auth credentials the auth provider added, `authOff` why no
 * credentials were added although some were configured (`AuthProvider.off`), `rejectedHint` the
 * provider's own hint for a 401 or 403 (OAuth), `authNote` a note appended to the 401/403 hint
 * (a bearer token that is set but not used). `intent` tells a write, whose outcome an error answer
 * can leave unknown; without it the request counts as a read.
 */
export interface FailedRequest {
  readonly method: string
  readonly url: string
  readonly intent?: Intent
  readonly headers?: Readonly<Record<string, string>>
  readonly principal?: Principal | undefined
  readonly authOff?: string | undefined
  readonly rejectedHint?: string | undefined
  readonly authNote?: string | undefined
}

function sentCredentials(request: FailedRequest): boolean {
  return Object.keys(request.headers ?? {}).some((name) => name.toLowerCase() === "authorization")
}

function clientErrorHint(ref: CommandRef | undefined): string {
  return `The engine rejected the request. Check parameters and body with \`pulse describe ${ref?.command ?? "<group> <command>"}\`.`
}

/** The 401 hint: Basic credentials rejected, an Authorization header rejected, or none sent. */
function unauthorizedHint(request: FailedRequest): string {
  const { principal } = request
  if (principal !== undefined) {
    return `The engine rejected the credentials of user ${principal.user} (source: ${principal.source}). Check the username and the password; \`pulse config show\` shows where each comes from. After a failed login the engine refuses the user for a few seconds (and locks it after repeated failures), so wait before retrying.`
  }
  if (sentCredentials(request)) return HINTS.rejected
  const why = request.authOff === undefined ? "" : `: ${request.authOff}`
  return `The engine requires authentication and pulse sent no credentials${why}. ${HINTS.unauthenticated}`
}

/** The 401/403 hint: the provider's own hint wins; the provider's note is appended. */
function rejectedHint(status: 401 | 403, request: FailedRequest): string {
  const hint = request.rejectedHint ?? (status === 401 ? unauthorizedHint(request) : HINTS[403])
  return request.authNote === undefined ? hint : `${hint} ${request.authNote}`
}

/** Hints that follow from the status alone. */
function statusHint(status: number, request: FailedRequest): string | undefined {
  if (status === 401 || status === 403) return rejectedHint(status, request)
  return status >= 500 ? HINTS.server : undefined
}

/** Longest error message a parse hint quotes. */
const MAX_PARSE_MESSAGE = 200

/** The errors of the first resource of a ParseException's `details` (deployments). */
function parseErrors(engine: EngineError): { resource: string; errors: Record<string, unknown>[] } {
  const details = engine.data?.details
  const [resource = "a resource", report] = isRecord(details)
    ? (Object.entries(details)[0] ?? [])
    : []
  const errors = isRecord(report) && Array.isArray(report.errors) ? report.errors : []
  return { resource, errors: (errors as unknown[]).filter(isRecord) }
}

/** `The engine could not parse x.bpmn: <first error> (line 5, column 72)`, pointing to data. */
function parseHint(engine: EngineError): string {
  const { resource, errors } = parseErrors(engine)
  const [first] = errors
  const text = typeof first?.message === "string" ? (first.message.split("\n")[0] ?? "") : ""
  const message =
    text.length > MAX_PARSE_MESSAGE ? `${text.slice(0, MAX_PARSE_MESSAGE - 1)}…` : text
  const where =
    typeof first?.line === "number" ? ` (line ${first.line}, column ${String(first.column)})` : ""
  const more = errors.length > 1 ? ` and ${errors.length - 1} more` : ""
  return `The engine could not parse ${resource}${message === "" ? "" : `: ${message}`}${where}${more}. Fix the file and deploy again; data.details lists every error with its line per resource.`
}

/** Hints for engine errors that mean something else than their status suggests. */
function engineHint(engine: EngineError | undefined): string | undefined {
  if (engine?.message !== undefined && UNKNOWN_ENGINE.test(engine.message)) return HINTS.engine
  if (engine?.type === "ParseException") return parseHint(engine)
  return engine?.type === QUERY_PARAM_EXCEPTION ? HINTS.queryParam : undefined
}

function hintFor(
  status: number,
  engine: EngineError | undefined,
  request: FailedRequest,
  ref?: CommandRef,
): string {
  const hint = statusHint(status, request) ?? engineHint(engine)
  if (hint !== undefined) return hint
  if (status !== 404) return clientErrorHint(ref)
  return isRoutingMiss(engine) ? HINTS.endpoint : notFoundHint(ref, engine)
}

function codeFor(status: number, engine: EngineError | undefined): ErrorCode {
  return engine?.type === QUERY_PARAM_EXCEPTION ? "HTTP_CLIENT_ERROR" : errorCodeForStatus(status)
}

/** `HTTP <status> <text>: <engine message>`; a message that only repeats the status line is dropped. */
function errorMessage(response: HttpResponse, engine: EngineError | undefined): string {
  const summary = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`
  const detail = engine?.message
  return detail === undefined || detail === "" || detail === summary
    ? summary
    : `${summary}: ${detail}`
}

/** Whether the error answer to a write leaves open what became of it, by c7-core's rule. */
export function isOutcomeOpen(response: HttpResponse): boolean {
  const engineType = parseEngineError(response)?.type
  return isOutcomeUnknown({ status: response.status, ...compact({ engineType }) })
}

export function httpError(
  response: HttpResponse,
  request: FailedRequest,
  ref?: CommandRef,
): PulseCliError {
  const engine = parseEngineError(response)
  const { status } = response
  const unknown = request.intent === "write" && isOutcomeOpen(response)
  return new PulseCliError(codeFor(status, engine), errorMessage(response, engine), {
    status,
    request: { method: request.method, url: request.url },
    hint: unknown
      ? `${unknownOutcomeHint(ref)} ${HINTS.gateway}`
      : hintFor(status, engine, request, ref),
    ...(unknown ? { mayHaveApplied: true } : {}),
    ...compact({
      engineType: engine?.type,
      engineMessage: engine?.message,
      engineCode: engine?.code,
      data: engine?.data,
    }),
  })
}

/**
 * A 3xx answer, which @miragon/pulse-http never follows: a redirected POST would turn into a GET
 * of a login page that "succeeds", and custom credential headers would travel to the other
 * origin. `redirect` is the transport's failure (the error's cause): `location` is where it
 * pointed, origin and path only (its query and fragment may carry tokens), the request's secrets
 * masked; `loginStatusCommand` the provider's (OAuth).
 */
export function redirectError(
  redirect: { readonly status?: number | undefined; readonly location?: string | undefined },
  request: { readonly method: string; readonly url: string },
  loginStatusCommand?: string,
): PulseCliError {
  const code = redirect.status ?? 0
  const statusText = statusTextOf(code, "")
  const status = `HTTP ${code}${statusText === "" ? "" : ` ${statusText}`}`
  const oauth =
    loginStatusCommand === undefined
      ? ""
      : ` \`${loginStatusCommand}\` shows whether the OAuth login is usable.`
  const { location } = redirect
  return new PulseCliError(
    "HTTP_REDIRECT",
    location === undefined ? `${status}: redirect` : `${status}: redirect to ${location}`,
    {
      status: code,
      request: { method: request.method, url: request.url },
      hint: `pulse does not follow redirects. Point --url (PULSE_CLI_URL or the profile url) at the REST API root itself, e.g. https:// when the server redirects from http://. A redirect to a login page means the credentials (headers) are missing or expired.${oauth}`,
    },
    redirect,
  )
}
