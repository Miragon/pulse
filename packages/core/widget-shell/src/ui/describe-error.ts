import { WEB_CODES } from "../protocol/web.js"
import { resolveLanguage } from "./host-context.js"
import { ERROR_LABELS, type ErrorKindLabels, type ErrorSource } from "./error-labels.js"
import type { PageHints } from "./page-hints.js"
import { thrownText } from "./thrown-text.js"
import { UnexpectedAnswerError } from "./unexpected-answer.js"
import type { FollowUp } from "./view-host.js"

/**
 * `unreachable` covers 502/503, `timeout` 408/504, `notOnServer` an inactive module,
 * `profileRefused` an engine whose profile the server refused (ENGINE_PROFILE_REFUSED),
 * `readOnly` a write to an engine whose profile is read-only (ENGINE_READ_ONLY), `notServed` a
 * call that does not read its engine's dialect (ENGINE_DIALECT_NOT_SERVED: a chat points to its
 * boards, a page to its processes and instances), `signedOut` a page's call that found
 * its session gone (the web app's `signed_out`) or replaced by a sign-in in another tab that the
 * page cannot go on with (`session_changed`), `unknownBoard` and
 * `boardRefused` a board the server does not show (UNKNOWN_BOARD) or whose file gives none
 * (BOARD_REFUSED), `engineNotSelected` a call that names no engine on a server of several without
 * a default (ENGINE_NOT_SELECTED), `unknownEngine` one that names an engine the server does not
 * have (UNKNOWN_ENGINE), `unknownProcess` a process key no version of which is deployed on the
 * engine read, `invalidArguments` a call whose arguments the tool's input schema refuses,
 * `otherConnector` a call that names another connector than the one server its caller reaches,
 * which the caller refuses before anything is sent (a view in a chat, the web app's page:
 * {@link OTHER_CONNECTOR_CODE}), `unexpectedAnswer` an answer the page cannot show
 * (`UnexpectedAnswerError`: its section's content threw on it), and `misconfigured` an engine the
 * server cannot read as it is set up, a URL that is no REST API root first ({@link MISCONFIGURED}),
 * never a missing entry, `rejected` a write the engine contract refused in its target's state
 * (`[rejected]`: an incident a retry does not take or no longer open, a cluster's 404 or 409), and
 * four ways a write's plan ran nothing (W7 (c) of #842): `planDeclined` the person's no where
 * their chat app asked them to run it (a write's failure toast does not say it, as a dismissed
 * dialog, `useActionFeedback`) and `planUnanswered` an ask it handed back unanswered (the write
 * hooks' codes, {@link PLAN_DECLINED_CODE}), `planRefused` a token the server refused
 * (`[PLAN_TOKEN_EXPIRED]` and its siblings: expired, another plan's, engine's or caller's, or not
 * signed by a key it holds), and `planUnconfirmed` a plan `useToolMutation` met, which only
 * `useConfirmedWrite` runs ({@link PLAN_UNCONFIRMED_CODE}).
 */
export const ERROR_KINDS = [
  "profileRefused",
  "readOnly",
  "notServed",
  "signedOut",
  "unknownBoard",
  "boardRefused",
  "engineNotSelected",
  "unknownEngine",
  "unknownProcess",
  "invalidArguments",
  "otherConnector",
  "unexpectedAnswer",
  "misconfigured",
  "unreachable",
  "timeout",
  "notOnServer",
  "unauthorized",
  "forbidden",
  "rejected",
  "planDeclined",
  "planUnanswered",
  "planRefused",
  "planUnconfirmed",
  "notFound",
  "failed",
  "unknown",
] as const

export type ErrorKind = (typeof ERROR_KINDS)[number]

export interface ErrorFacts {
  kind: ErrorKind
  status?: number
  source: ErrorSource
  raw: string | null
  /** The raw text without bracketed status, engine-id suffix and write caveat; null when nothing is left. */
  reason: string | null
  /** A write whose answer never came may have gone through; retrying blindly could apply it twice. */
  mayHaveApplied: boolean
}

export interface DescribedError {
  kind: ErrorKind
  /** What happened, one line ("Die Engine prod ist nicht erreichbar (HTTP 503)"). */
  title: string
  hint: string
  details: string | null
}

const BRACKET_STATUS = /\[(\d{3})(?:[\s\]])/
/** The engine id the engine client appends or leads with, or the engine module's errors quote. */
const ENGINE_ID =
  /\(engine ([^\s)]+)\)|\bengine (\S+) (?:unreachable|did not respond)|connection to engine (\S+) failed|\bEngine "([^"\s]{1,120})"/
const ENGINE = /\bengine\b|ProcessEngineException|\bCamunda\b|\bCIB seven\b/i
/**
 * The engine module's codes for an engine it does not use, and for a write it does not send. The
 * server leads its text with them; anchored, so an engine's message that quotes one is no refusal.
 */
const PROFILE_REFUSED = /^\[ENGINE_PROFILE_REFUSED\]/
const READ_ONLY = /^\[ENGINE_READ_ONLY\]/
/** The engine module's code for a call its engine's dialect does not take, anchored alike. */
const NOT_SERVED = /^\[ENGINE_DIALECT_NOT_SERVED\]/
/** The engine module's codes for a board it does not show, and for one whose file gives none. */
const UNKNOWN_BOARD = /^\[UNKNOWN_BOARD\]/
const BOARD_REFUSED = /^\[BOARD_REFUSED\]/
/** The engine module's codes for a call that names no engine of several, and an engine it lacks. */
const ENGINE_NOT_SELECTED = /^\[ENGINE_NOT_SELECTED\]/
const UNKNOWN_ENGINE = /^\[UNKNOWN_ENGINE\]/
/**
 * The engine module's refusal of a process key no version of which is deployed on the engine
 * (`unknownKeyError`, a model tool's: `engine_process_stats`, `engine_activity_counts`), which
 * carries no code, and a screen's or a list's, which leads with one (`UnknownProcessError`);
 * anchored, so an engine's message that quotes either is none.
 */
const UNKNOWN_PROCESS =
  /^(?:\[UNKNOWN_PROCESS\]|No process definition with key "[^"\n]{0,200}" is deployed on this engine\.)/
/**
 * The MCP SDK's refusal of arguments the tool's input schema does not take (JSON-RPC -32602), and
 * the same refusal as a client hands it on without the SDK's lead (claude.ai's artifact runtime:
 * "Invalid arguments for tool engine_activity_counts: Unknown key "n".").
 */
const INVALID_ARGUMENTS =
  /^(?:MCP error -32602: )?(?:Input validation error: |Invalid arguments for tool [\w./-]+: )/
/**
 * An engine the server cannot read as it is set up: the engine contract's failure the server leads
 * a read's text with (`[misconfigured]`: a Camunda 8 cluster's 404 at a URL that is no REST root,
 * its version below Pulse's, no secondary storage, a credential, scope or grant its login refuses,
 * a redirect; an id Camunda 7's contract refuses to send), and the hint the server adds to a
 * Camunda 7 404 from a path the REST API does not serve ("No such endpoint: check that the engine
 * URL points at the REST API root itself …", engine-connector's engine-error.ts) right after the
 * engine id it appends. Both anchored, so an engine's text that quotes either is none; both before
 * the 404, which they carry.
 */
const MISCONFIGURED = /^\[misconfigured\]|\(engine [^\s)]+\)\. No such endpoint: /
const TOOL_MISSING = /\btool\b[^\n]*\bnot found\b|\bunknown tool\b|-32601\b|\bmethod not found\b/i
const TIMEOUT = /\(timeout\)|\btimed? ?out\b|-32001\b|did not respond within/i
const UNREACHABLE =
  /\bunreachable\b|\bconnection to \S+(?: \S+)? failed\b|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|\bfailed to fetch\b|\bfetch failed\b|\bnetworkerror\b|\bload failed\b/i
/** The engine client's caveat on a write whose outcome is unknown, and a cluster's (c8-core's). */
const WRITE_CAVEAT =
  /the \w+ may still have been applied\b|\bthe cluster may have applied the change\b/i
const STATUS_CODE = /\[\d{3}(?:\s[^\]\n]{0,120})?\]\s*/
const LEADING_CODE = /^\[[^\]\n]{1,120}\]\s*/
const ENGINE_SUFFIX = /\(engine [^\s)]+\)$/
/** The engine id before a hint the server adds after it: "… (engine c8) The profile's url …". */
const ENGINE_BEFORE_HINT = /\(engine [^\s)]+\) (?=\p{Lu})/u
/** A sentence's end, after which the hint follows as it is. */
const SENTENCE_END = /[.!?:]$/

/** Whitespace is trimmed with trimEnd, not `\s*`: a leading `\s*` on an unanchored pattern backtracks polynomially (CodeQL js/polynomial-redos) on wire text. */

/** The text before the write caveat, without the separator that led into it. */
function withoutWriteCaveat(text: string): string {
  const caveat = WRITE_CAVEAT.exec(text)
  if (!caveat) return text
  const head = text.slice(0, caveat.index).trimEnd()
  return /[—;.-]$/.test(head) ? head.slice(0, -1).trimEnd() : head
}

/**
 * The text without the engine id the server appends: at its end, or before the hint it adds,
 * which then follows the message as a sentence of its own ("No message available. The profile's
 * url must …"), never run together with it.
 */
function withoutEngineSuffix(text: string): string {
  const trimmed = text.trimEnd()
  const suffix = ENGINE_SUFFIX.exec(trimmed)
  if (suffix) return trimmed.slice(0, suffix.index).trimEnd()
  const beforeHint = ENGINE_BEFORE_HINT.exec(trimmed)
  if (!beforeHint) return text
  const message = trimmed.slice(0, beforeHint.index).trimEnd()
  const hint = trimmed.slice(beforeHint.index + beforeHint[0].length)
  if (message === "") return hint
  return `${SENTENCE_END.test(message) ? message : `${message}.`} ${hint}`
}

function reasonOf(text: string): string | null {
  const rest = withoutWriteCaveat(text)
  const code = STATUS_CODE.exec(rest)
  const words = code ? rest.slice(code.index + code[0].length) : rest.replace(LEADING_CODE, "")
  return withoutEngineSuffix(words).trim() || null
}

/** What whoever threw the error says beside its text (`code`, `connector`, a status). */
export const fieldOf = (error: unknown, name: string): unknown =>
  (error as Record<string, unknown> | null | undefined)?.[name]

/** A numeric HTTP status on the error object (`status` / `httpStatus`), or in its text. */
function statusOf(error: unknown, text: string): number | undefined {
  for (const key of ["httpStatus", "status"]) {
    const value = fieldOf(error, key)
    if (typeof value === "number" && value >= 100 && value <= 599) return value
  }
  const match = BRACKET_STATUS.exec(text)
  return match ? Number(match[1]) : undefined
}

/** The connection named as a source: a page's, by the name the page knows it under. */
const connectorSource = (name: string): ErrorSource => ({ type: "connector", name })

/**
 * Who failed: the engine the text names by its id; else the connection the call went to, where
 * the page knows it (`connectorOf`), which answered whatever its text says, so a text that names
 * an engine without its id (a server of the page's own may mean a search engine) is still that
 * connection's; else the engine the text names; else none. A chat's view knows no connection, so
 * its words stay the engine's or the data source's.
 */
function sourceOf(text: string, connector: string | undefined): ErrorSource {
  const id = ENGINE_ID.exec(text)
  if (id) return { type: "engine", id: id[1] ?? id[2] ?? id[3] ?? id[4] }
  if (connector !== undefined) return connectorSource(connector)
  if (ENGINE.test(text)) return { type: "engine" }
  return { type: "unknown" }
}

/**
 * The connection a page's failure names (the `connector` of a `ToolResultError`, an
 * `UnexpectedAnswerError` or a `PageCallError`), no text; none for anything else, a blank name
 * included.
 */
function connectorOf(error: unknown): string | undefined {
  const named = fieldOf(error, "connector")
  return typeof named === "string" && named.trim() !== "" ? named : undefined
}

function kindOfStatus(status: number): ErrorKind {
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  if (status === 404) return "notFound"
  if (status === 408 || status === 504) return "timeout"
  if (status === 502 || status === 503) return "unreachable"
  return "failed"
}

/**
 * The server's refusals its text names, each by its code or the SDK's own words, in this order; and
 * a refused login the engine contract's failure leads a read's text with (a screen's, a board's
 * diagram), a status or none: a Camunda 8 token endpoint's refusal reads as Camunda 7's 401 does.
 */
const NAMED_KINDS: ReadonlyArray<readonly [RegExp, ErrorKind]> = [
  [PROFILE_REFUSED, "profileRefused"],
  [READ_ONLY, "readOnly"],
  [NOT_SERVED, "notServed"],
  [UNKNOWN_BOARD, "unknownBoard"],
  [BOARD_REFUSED, "boardRefused"],
  [ENGINE_NOT_SELECTED, "engineNotSelected"],
  [UNKNOWN_ENGINE, "unknownEngine"],
  [UNKNOWN_PROCESS, "unknownProcess"],
  [INVALID_ARGUMENTS, "invalidArguments"],
  [MISCONFIGURED, "misconfigured"],
  [TOOL_MISSING, "notOnServer"],
  [/^\[unauthorized\]/, "unauthorized"],
  [/^\[forbidden\]/, "forbidden"],
  [/^\[rejected\]/, "rejected"],
  [/^\[PLAN_TOKEN_[A-Z_]{1,40}\]/, "planRefused"],
]

/**
 * The code a caller that reaches one server sets on its refusal of a call that names another
 * connector (`ToolCallOptions.connector`), before anything is sent (`otherConnectorRefusal`): a
 * view in a chat reads the server that shows it alone (`ExtAppsViewHost`), the web app's page its
 * own (`webToolCaller`). No text carries it, so no server's text that quotes the refusal's words
 * reads as one.
 */
export const OTHER_CONNECTOR_CODE = "other_connector"

/**
 * The codes the write hooks (`useConfirmedWrite`, `useToolMutation`; `plan-not-run.ts`) set on a
 * write whose plan ran nothing where the person's chat app asked them within the call: their no
 * (`declined`), and an ask it handed back unanswered (`input_required`). No text carries them, as
 * {@link OTHER_CONNECTOR_CODE}.
 */
export const PLAN_DECLINED_CODE = "plan_declined"
export const PLAN_UNANSWERED_CODE = "plan_unanswered"
/**
 * The code `useToolMutation` sets where its write answered with a plan (`plan-not-run.ts`): the
 * write plans first, which only `useConfirmedWrite` runs, so nothing was sent.
 */
export const PLAN_UNCONFIRMED_CODE = "plan_unconfirmed"

/** The kinds a host's or a hook's code names (`kindOfCode`), past the session's. */
const CODE_KINDS: ReadonlyMap<unknown, ErrorKind> = new Map<unknown, ErrorKind>([
  [OTHER_CONNECTOR_CODE, "otherConnector"],
  [PLAN_DECLINED_CODE, "planDeclined"],
  [PLAN_UNANSWERED_CODE, "planUnanswered"],
  [PLAN_UNCONFIRMED_CODE, "planUnconfirmed"],
])

function kindOf(text: string, status: number | undefined): ErrorKind {
  const named = NAMED_KINDS.find(([pattern]) => pattern.test(text))
  if (named) return named[1]
  if (status !== undefined) return kindOfStatus(status)
  if (TIMEOUT.test(text)) return "timeout"
  if (UNREACHABLE.test(text)) return "unreachable"
  return "unknown"
}

/**
 * The web app's codes of a page whose session is gone: none, or one a sign-in in another tab
 * replaced that the page cannot go on with.
 */
const SESSION_GONE: ReadonlySet<unknown> = new Set([WEB_CODES.signedOut, WEB_CODES.sessionChanged])

/** The kind a refusal's code names, where its host set one; none for anything else. */
function kindOfCode(code: unknown): ErrorKind | undefined {
  if (SESSION_GONE.has(code)) return "signedOut"
  return CODE_KINDS.get(code)
}

/**
 * An answer the page cannot show: the page's own failure, so what it threw is no wire text to read
 * a source or a status from (a thrown text that names an engine is the page's, not the engine's);
 * its source is the connection the answer came from, where the page knows it.
 */
function unexpectedFacts(raw: string | null, connector: string | undefined): ErrorFacts {
  return {
    kind: "unexpectedAnswer",
    source: connector === undefined ? { type: "unknown" } : connectorSource(connector),
    raw,
    reason: raw,
    mayHaveApplied: false,
  }
}

/**
 * The wire carries text only, so the facts are read from it, past a code a host's own refusal
 * carries and the connection a page's call went to. Pure: no words, no locale.
 */
export function classifyError(error: unknown): ErrorFacts {
  const raw = thrownText(error)
  const connector = connectorOf(error)
  if (error instanceof UnexpectedAnswerError) return unexpectedFacts(raw, connector)
  const text = raw ?? ""
  const status = statusOf(error, text)
  return {
    // The code a refusal carries (`WebApiError.code`, {@link OTHER_CONNECTOR_CODE}), no text.
    kind: kindOfCode(fieldOf(error, "code")) ?? kindOf(text, status),
    ...(status !== undefined ? { status } : {}),
    source: sourceOf(text, connector),
    raw,
    reason: reasonOf(text),
    // `writeCall` marks a write's call that failed without an answer.
    mayHaveApplied: WRITE_CAVEAT.test(text) || fieldOf(error, "mayHaveApplied") === true,
  }
}

/**
 * The server's refusals no retry changes: it refuses at once and keeps refusing until its operator
 * changes the profile or the board file, the user signs in again, or the call asks otherwise. A
 * refused profile fails every read and write to its engine; a read-only one fails only writes,
 * which the view's data layer never retries anyway; a call that does not read its engine's
 * dialect fails alike on every try; a page whose session ended fails every call
 * until its user signs in again; a board the server does not show, a call that names no engine of
 * several or one the server does not have, a process no version of which is deployed there, and
 * arguments the tool does not take, fail the same call alike every time; a call that names a
 * connector its host does not reach is refused alike every time, before anything is sent; an
 * answer the page cannot show is the same answer again on a retry, which the page's reads keep 30 s;
 * and a write that plans first answers its plan again to `useToolMutation`, which runs no plan.
 */
const PERMANENT_KINDS: ReadonlySet<ErrorKind> = new Set([
  "profileRefused",
  "readOnly",
  "notServed",
  "signedOut",
  "unknownBoard",
  "boardRefused",
  "engineNotSelected",
  "unknownEngine",
  "unknownProcess",
  "invalidArguments",
  "otherConnector",
  "unexpectedAnswer",
  "planUnconfirmed",
])

/** A failure the view neither retries by itself nor offers Try again for: its hint says the way out. */
export function isPermanentError(error: unknown): boolean {
  return PERMANENT_KINDS.has(classifyError(error).kind)
}

/**
 * A page's call that found its session gone (the web app's `signed_out`, or `session_changed` for
 * one a sign-in in another tab replaced). The page's frame says so, once, with its way out: a
 * view's own states step back from it (no error box, no strip, no footer alert), and it says
 * nothing about an engine, which no call reached.
 */
export function isSessionEnded(error: unknown): boolean {
  return classifyError(error).kind === "signedOut"
}

/**
 * The refusals whose words on a page lead to its start page: what the page asked for is not
 * there (a board, an argument, a module, a view of one engine whose dialect its route does not
 * read), so its state links there where the host has one.
 */
const START_PAGE_KINDS: ReadonlySet<ErrorKind> = new Set([
  "notServed",
  "unknownBoard",
  "invalidArguments",
  "notOnServer",
])

export function leadsToStartPage(kind: ErrorKind): boolean {
  return START_PAGE_KINDS.has(kind)
}

export interface DescribeErrorOptions {
  fallbackTitle?: string
  /**
   * What the host does with a hand-off (`ViewHost.followUp`), which says where the view sits: a
   * chat's words (`chat`, the default) may send the reader there, a page's (`copy`, `none`) say
   * what to do on the page, as the view frame's do (`pageHints`).
   */
  followUp?: FollowUp
  /**
   * A page's words of what to do (`ViewHost.pageHints`), which its host brings: a page's
   * `followUp` reads them where a kind's chat words would send the reader to the chat.
   */
  pageHints?: PageHints | undefined
}

/**
 * Never the raw "[503 ProcessEngineException] …" as the headline; feed the result to pulse-ui's
 * `ErrorState`. A write whose answer never came may have gone through (`mayHaveApplied`): its hint
 * says to check the current state first, as the toast's line does, never the kind's "try again".
 */
export function describeError(
  error: unknown,
  locale: string | undefined,
  options: DescribeErrorOptions = {},
): DescribedError {
  const language = resolveLanguage(locale)
  const labels = ERROR_LABELS[language]
  const facts = classifyError(error)
  const words: ErrorKindLabels = labels[facts.kind]
  const source = labels.source({ source: facts.source })
  const status = facts.status === undefined ? "" : labels.status({ status: facts.status })
  const title =
    facts.kind === "unknown" && options.fallbackTitle
      ? options.fallbackTitle
      : words.title({ source, status })
  const page = (options.followUp ?? "chat") !== "chat"
  return {
    kind: facts.kind,
    title,
    hint: facts.mayHaveApplied
      ? labels.mayHaveApplied()
      : (page && options.pageHints?.[language][facts.kind]) ||
        words.hint({ source: facts.source.type }),
    details: facts.raw,
  }
}
