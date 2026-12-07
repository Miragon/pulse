/**
 * The token store of the client credentials grant: one file per client in the token directory,
 * `client-<first 32 hex characters of the SHA-256 of the endpoint, the client, its secret, the
 * audience and the scopes>.json` (no secret in clear, the scopes in any order alike), written
 * atomically with mode 0600 under the lock of the login cache (cache.ts), so every run of the same
 * client takes the one token the first run asked for until the shared policy renews it (`EXPIRY`
 * of @miragon/pulse-http/oauth). The file also keeps the hold of a token request that failed
 * (decision 17 of issue 841) with what its answer said, so a held run fails with the code and the
 * words of the first: the endpoint is asked again only once its hold ends, by any run, so a loop
 * on a wrong secret sends one request a minute and a rate limit is waited out as its Retry-After
 * asks, a day at most. While a failure that passes by itself holds (no answer, a 5xx, a 408, a
 * 425, a rate limit), a run still sends a stored token that has not expired, as the package keeps
 * one within a run: `heldRun`, the one rule of a run, `pulse auth status` and `--dry-run`. A new
 * token, another configuration (another file) or `pulse auth logout` ends a hold sooner. A file
 * that holds no such JSON counts as empty and is replaced by the next write, and a time in it no
 * date holds is read as none (a token's receipt) or bounded (an expiry, a hold); one that cannot
 * be read or written is CONFIG. Messages never quote the file.
 */

import {
  type AnswerProblem,
  isExpired,
  type TokenFailureKind,
  type TokenRecord,
  type TokenStore,
  tokenKey,
  TokenFailure,
} from "@miragon/pulse-http/oauth"
import { configError } from "../../config/config-error.js"
import type { ClientCredentialsConfig } from "../../config/types.js"
import { isRecord } from "../../util.js"
import { withCacheLock } from "./cache.js"
import { sanitize } from "./http.js"
import type { OAuthDeps } from "./types.js"

type StoreDeps = Pick<OAuthDeps, "fs" | "withLock" | "tokenDir" | "timeoutMs" | "now">

/** The longest hold the store keeps: a day, whatever a Retry-After asks. */
const LONGEST_HOLD_MS = 86_400_000

/** The latest time a date holds (ECMAScript's time range); a later expiry reads as this one. */
const LATEST_MS = 8.64e15

/** A failed token request, held until `until` (epoch ms), with what its answer said. */
interface Hold {
  readonly since: number
  readonly until: number
  readonly kind: TokenFailureKind
  readonly status: number | null
  /** The answer's reason phrase, the standard one when it sent none. */
  readonly statusText: string | null
  /** The answer's `error`, reduced to a code's characters (`TokenFailure.code`). */
  readonly code: string | null
  /** The answer's `error_description`, as messages show it (sanitized). */
  readonly description: string | null
  /** What was wrong with a 200 answer. */
  readonly problem: AnswerProblem | null
  /** For the problem token-type: the `token_type` the answer named, as messages show it. */
  readonly tokenType: string | null
}

/** What the file of a client holds: its token and the hold of its last failed request. */
export interface ClientFile {
  readonly token?: TokenRecord | undefined
  readonly held?: Hold | undefined
}

/** What the hold of a client's file does to a run at a time. */
export interface HeldRun {
  /** The failure the run fails with when it sends no token. */
  readonly failure: TokenFailure
  /** When the hold ends (epoch ms). */
  readonly until: number
  /** The stored token the run still sends: one not expired, after a failure that passes. */
  readonly kept: TokenRecord | undefined
}

/** A request the hold of a client's file refuses before it goes out. */
export class HeldFailure extends Error {
  constructor(readonly run: HeldRun) {
    super(run.failure.message, { cause: run.failure })
  }
}

/** The path of a client's file in the token directory. */
export async function clientTokenPath(
  config: ClientCredentialsConfig,
  deps: Pick<OAuthDeps, "tokenPath">,
): Promise<string> {
  const { tokenEndpoint, clientId, clientSecret, audience, scopes } = config
  const identity = ["client_credentials", tokenEndpoint, clientId, clientSecret, audience ?? null]
  const key = await tokenKey([...identity, [...scopes].sort()])
  return deps.tokenPath(`client-${key.slice(0, 32)}.json`)
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

/** A time a date holds. */
const isTime = (value: unknown): value is number => isNumber(value) && Math.abs(value) <= LATEST_MS

/** `time` within the times a date holds. */
const bounded = (time: number): number => Math.min(Math.max(time, -LATEST_MS), LATEST_MS)

const textOf = (value: unknown): string | null => (typeof value === "string" ? value : null)

const PROBLEMS: Readonly<Record<AnswerProblem, true>> = {
  "not-json": true,
  "no-token": true,
  "token-syntax": true,
  "token-type": true,
}

const isProblem = (value: unknown): value is AnswerProblem =>
  typeof value === "string" && Object.hasOwn(PROBLEMS, value)

function tokenOf(value: unknown): TokenRecord | undefined {
  if (!isRecord(value) || typeof value.accessToken !== "string" || !isTime(value.receivedAt)) {
    return undefined
  }
  const { accessToken, receivedAt, expiresAt, scope } = value
  return {
    accessToken,
    receivedAt,
    expiresAt: isNumber(expiresAt) ? bounded(expiresAt) : undefined,
    scope: typeof scope === "string" ? scope : undefined,
  }
}

function holdOf(value: unknown): Hold | undefined {
  if (!isRecord(value) || !isTime(value.since) || !isNumber(value.until)) return undefined
  const { since, until, kind, status, problem } = value
  if (typeof kind !== "string") return undefined
  return {
    since,
    until: Math.min(Math.max(until, since), since + LONGEST_HOLD_MS),
    kind: kind as TokenFailureKind,
    status: isNumber(status) ? status : null,
    statusText: textOf(value.statusText),
    code: textOf(value.code),
    description: textOf(value.description),
    problem: isProblem(problem) ? problem : null,
    tokenType: textOf(value.tokenType),
  }
}

function parsed(text: string): ClientFile {
  try {
    const value: unknown = JSON.parse(text)
    if (!isRecord(value) || value.version !== 1) return {}
    return { token: tokenOf(value.token), held: holdOf(value.held) }
  } catch {
    return {}
  }
}

/** `EACCES`, `EISDIR`, ... of a file system error, else its message. */
function reasonOf(error: unknown): string {
  const code = isRecord(error) ? error.code : undefined
  if (typeof code === "string") return code
  return error instanceof Error ? error.message : String(error)
}

/** The file of a client: empty when there is none or it holds no such JSON; CONFIG on I/O. */
export async function readClientFile(
  path: string,
  deps: Pick<OAuthDeps, "fs">,
): Promise<ClientFile> {
  try {
    if (!(await deps.fs.exists(path))) return {}
    return parsed(new TextDecoder().decode(await deps.fs.readFile(path)))
  } catch (error) {
    throw configError(
      `Cannot read the token file ${path} (${reasonOf(error)})`,
      "Check the permissions of the token directory and file.",
    )
  }
}

async function writeClientFile(path: string, file: ClientFile, deps: StoreDeps): Promise<void> {
  const { token, held } = file
  const text = JSON.stringify({ version: 1, token: token ?? null, held: held ?? null }, null, 2)
  try {
    await deps.fs.writeFile(path, `${text}\n`, { mode: 0o600 })
  } catch (error) {
    throw configError(
      `Cannot write the token file ${path} (${reasonOf(error)})`,
      "Check the permissions of the token directory.",
    )
  }
}

/** The failure the hold `held` keeps at `now`, as its answer said; none outside the hold. */
function heldFailure(held: Hold | undefined, now: number): TokenFailure | undefined {
  if (held === undefined || now < held.since || now >= held.until) return undefined
  const { since, until, kind, status, statusText, code, description, problem, tokenType } = held
  return new TokenFailure(kind, {
    holdMs: until - since,
    recordedAt: since,
    status: status ?? undefined,
    statusText: statusText ?? undefined,
    error: code ?? undefined,
    description: description ?? undefined,
    problem: problem ?? undefined,
    tokenType: tokenType ?? undefined,
  })
}

/** For how long `failure` holds the endpoint: its hold, a day at most. */
export function heldFor(failure: TokenFailure): number {
  return Math.min(failure.holdMs, LONGEST_HOLD_MS)
}

/** The `token_type` of a failure as messages show it (token.ts's `answerError`). */
function tokenTypeText(tokenType: unknown): string | null {
  if (tokenType === undefined) return null
  return sanitize(typeof tokenType === "string" ? tokenType : JSON.stringify(tokenType))
}

/** The hold of `failure` from `now` on, as the file keeps it. */
function holdFrom(failure: TokenFailure, now: number): Hold {
  const { kind, status, statusText, code, description, problem, tokenType } = failure
  return {
    since: now,
    until: now + heldFor(failure),
    kind,
    status: status ?? null,
    statusText: statusText ?? null,
    code: code ?? null,
    description: description === undefined ? null : sanitize(description),
    problem: problem ?? null,
    tokenType: tokenTypeText(tokenType),
  }
}

/**
 * A token as `clientCredentialsTokens` reads it: one whose answer named no lifetime counts as one
 * of 300 s (the package's assumption for this grant).
 */
export function withLifetime(record: TokenRecord): TokenRecord {
  return { ...record, expiresAt: record.expiresAt ?? record.receivedAt + 300_000 }
}

/** The token a held run may still send: the stored one while it has not expired. */
export function validToken(stored: TokenRecord | undefined, now: number): string | undefined {
  return stored === undefined || isExpired(withLifetime(stored), now)
    ? undefined
    : stored.accessToken
}

/** The failures that pass by themselves, after which a valid token goes out (the package's). */
const PASSING: ReadonlySet<TokenFailureKind> = new Set([
  "unavailable",
  "unreachable",
  "timeout",
  "rate-limited",
])

/**
 * What the hold of `file` does to a run at `now`, the one rule of a run, `pulse auth status` and
 * `--dry-run`: the failure it repeats and, after a failure that passes by itself, the stored token
 * the run still sends while it has not expired; none without a hold.
 */
export function heldRun(file: ClientFile, now: number): HeldRun | undefined {
  const failure = heldFailure(file.held, now)
  if (failure === undefined || file.held === undefined) return undefined
  const kept = PASSING.has(failure.kind) && validToken(file.token, now) !== undefined
  return { failure, until: file.held.until, kept: kept ? file.token : undefined }
}

/**
 * The client's file at `path` as @miragon/pulse-http/oauth's TokenStore: a read hands over the
 * stored token, a write keeps a new one and ends a hold, and the lock refuses a held request
 * before it goes out (`HeldFailure`) and keeps the hold of one that failed.
 */
export function clientStore(path: Promise<string>, deps: StoreDeps): TokenStore {
  return {
    read: async () => (await readClientFile(await path, deps)).token,
    write: async (_key, record) => {
      await writeClientFile(await path, { token: record }, deps)
    },
    exclusive: async (_key, work) => {
      const file = await path
      return withCacheLock(file, deps, async () => {
        const stored = await readClientFile(file, deps)
        const held = heldRun(stored, deps.now())
        if (held !== undefined) throw new HeldFailure(held)
        try {
          return await work()
        } catch (error) {
          if (!(error instanceof TokenFailure)) throw error
          await writeClientFile(file, { ...stored, held: holdFrom(error, deps.now()) }, deps)
          throw error
        }
      })
    },
  }
}

/** Removes the client's file and its hold under the lock; false when there was none. */
export async function removeClientFile(path: string, deps: StoreDeps): Promise<boolean> {
  return withCacheLock(path, deps, async () => {
    try {
      return await deps.fs.remove(path)
    } catch (error) {
      throw configError(
        `Cannot remove the token file ${path} (${reasonOf(error)})`,
        "Check the permissions of the token directory.",
      )
    }
  })
}
