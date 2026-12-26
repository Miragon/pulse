/**
 * The write audit line (W6 and W11 of #842): every call of a registrar tool that writes (its
 * annotations lack `readOnlyHint`, the toolsets' rule) leaves one line on stdout once it answered,
 * at every `MCP_LOG_LEVEL`:
 *
 *   write engine_resolve_incident done ref=6047811963092183 engine="prod-a" caller="alice" incidentId="i-1"
 *   write engine_set_job_retries refused ref=211 engine="archive" caller=- jobId="j-1"
 *   write engine_set_job_retries_batch failed ref=93 engine="prod-a" caller="bob" jobIds=["j-1","j-2"]
 *
 * - The outcome: `done` (the tool answered), `refused` (Pulse refused it before sending, as the
 *   tool's `audit.refused` says, or refused its plan's token), `may-have-applied` (the failure, or
 *   the first of its causes that has a `mayHaveApplied`, says so by it: the transport's of an answer lost after
 *   the write left, or the module's of an error answer that is not the engine's own, a proxy's 504
 *   say), else `failed` (the engine's error answer, or no engine reached). A destructive or bulk
 *   write's call that only answers its plan (write-plan.ts) writes nothing and leaves no line; one
 *   refused before its plan answered leaves the line its write would, `refused` by the same rule. A
 *   write still open when the server stops leaves its one line then, `may-have-applied`
 *   (`endOpenWrites`).
 * - The reference: minted per write, at least 1 and below 2^53, so every JSON writer keeps its
 *   digits (Camunda 8's `operationReference` is an int64 of at least 1). The handler reads it
 *   (`currentOperationReference`) to send it with a cluster write that takes one.
 * - The engine: the one the call goes to, as the tool's `audit.engine` routes it; `-` for none.
 * - The caller: `callerUserId` of the server's own OAuth, read once per request
 *   (request-context.ts); a page's call through the web app reaches `/mcp` with its session's
 *   token and so names the same user. `-` without OAuth.
 * - What it acted on: the ids and names in the arguments the tool's `audit.targets` names, a
 *   list's first 100 and how many more, and a flag that widens the reach (`all=true`) where it is
 *   set.
 * - The reason (W11 (a)): the argument `audit.reason` names, keyed by the reference on its line,
 *   cut at 500 characters (the longest reason the editors take).
 *
 * It never holds a value: no other argument and no result, so variables, business keys and
 * payloads stay out, as the request log keeps arguments out at `info`. Every text a caller chose
 * (the caller, the engine, an id, the reason) goes through the tool's `audit.mask` (the engine
 * module's masks the request's credential by the transport's rule, which only it may import), is
 * cut, has its control, format and line-separator characters replaced by the request log's rule
 * (log-text.ts) and is quoted as JSON: one field of one line. No line of the request log starts
 * with a caller's text, at any level: a method MCP does not name is quoted, every line of the trace
 * starts with `[trace] ` (request-log.ts). A module's failure indents every line after its first and
 * `MCP_OAUTH_DEBUG` cleans its lines (log-text.ts). So no request writes a line that starts like
 * this one.
 *
 * A hook that throws neither fails the write nor drops its line: an engine it cannot name is `-`,
 * a text it cannot mask is withheld whole (`***`), a failure it cannot class is `failed`.
 */
import { AsyncResource } from "node:async_hooks"
import { randomBytes } from "node:crypto"
import type { ServerContext, ToolAnnotations } from "@modelcontextprotocol/server"
import { cut, sanitize } from "./log-text.js"
import { PlanTokenError } from "./plan-token.js"
import { getMcpRequestInfo, runAsWrite } from "./request-context.js"

type WriteOutcome = "done" | "refused" | "may-have-applied" | "failed"

/**
 * An argument that says what a write acts on: one that holds an id, a name, a list of them or a
 * flag that widens the reach, or a `list` of objects (a worker's topics), whose entries are named by
 * their members `by`, the texts among them joined by a space, never whole.
 */
export type AuditTarget<TArgs> =
  (keyof TArgs & string) | { readonly list: keyof TArgs & string; readonly by: readonly string[] }

/** What a write tool's audit line names besides the tool, the caller and the outcome. */
export interface WriteAudit<TArgs> {
  /**
   * The arguments that say what the write acts on, which the line names and its plan shows
   * (write-plan.ts), no other: never a value it writes, a business key, a payload or free text.
   */
  readonly targets?: readonly AuditTarget<TArgs>[]
  /** The argument that holds the write's reason. */
  readonly reason?: keyof TArgs & string
  /** The engine the call goes to by its arguments, as its module routes it. */
  readonly engine?: (args: TArgs) => string | undefined
  /** Whether a failure is the module's refusal: the call was refused before anything was sent. */
  readonly refused?: (error: unknown) => boolean
  /** A text a caller chose with the secrets of the call `args` names masked. */
  readonly mask?: (text: string, args: TArgs) => string
}

/** The longest caller, engine, id or name the line writes; a reason's is the editors' cap. */
const TEXT_MAX = 200
const REASON_MAX = 500
const IDS_MAX = 100
/** How deep the line looks for `mayHaveApplied` in a failure's causes. */
const CAUSES_MAX = 8
/** A text whose mask threw, withheld whole, as the transport writes a secret. */
const WITHHELD = "***"

/** What `hook` answers, else `fallback` where it throws: a hook never fails a write or its line. */
function hooked<T>(hook: () => T, fallback: T): T {
  try {
    return hook()
  } catch {
    return fallback
  }
}

/** At least 1 and at most 2^53 - 1, from 53 random bits. */
function mintOperationReference(): number {
  return Math.max(1, Number(randomBytes(8).readBigUInt64BE() >> 11n))
}

/**
 * Whether `error`, or an error it was caused by, says the write may have left: its outcome is
 * unknown, so its line says `may-have-applied` and its module may drop the reads it kept that the
 * write changes. The outermost that says so either way decides, since only it knows the write: the
 * request for a token that got no answer may have left, the write that waited for the token did not.
 */
export function mayHaveApplied(error: unknown): boolean {
  let failure = error
  for (let depth = 0; depth <= CAUSES_MAX; depth += 1) {
    if (typeof failure !== "object" || failure === null) return false
    const { mayHaveApplied: said, cause } = failure as { mayHaveApplied?: unknown; cause?: unknown }
    if (typeof said === "boolean") return said
    failure = cause
  }
  return false
}

/** The outcome of a write that failed with `error`; a plan's token refused is refused (write-plan.ts). */
function failedOutcome(error: unknown, refused?: (error: unknown) => boolean): WriteOutcome {
  if (mayHaveApplied(error)) return "may-have-applied"
  return error instanceof PlanTokenError || refused?.(error) === true ? "refused" : "failed"
}

type Mask = (text: string) => string

/** A caller's text as the line writes it inside its quotes. */
const clean = (text: string, max: number, mask: Mask) => sanitize(cut(mask(text), max))

const quoted = (text: string, max: number, mask: Mask) => JSON.stringify(clean(text, max, mask))

/** The argument `target` names. */
export const argumentOf = <TArgs>(target: AuditTarget<TArgs>): string =>
  typeof target === "string" ? target : target.list

/** Each of `entries` by its members `by` that are texts; none for what is no list. */
function entryNames(entries: unknown, by: readonly string[]): string[] | undefined {
  if (!Array.isArray(entries)) return undefined
  return entries.map((entry: Record<string, unknown> | null) =>
    by
      .map((member) => entry?.[member])
      .filter((text) => typeof text === "string")
      .join(" "),
  )
}

/**
 * What the call with `args` acts on by `audit`'s targets, each under its argument's name, as its
 * line and its plan name it. An argument it leaves out says nothing, and so does a flag not set.
 */
export function namedTargets<TArgs>(
  audit: WriteAudit<TArgs> | undefined,
  args: TArgs,
): Record<string, unknown> {
  const named = (audit?.targets ?? []).map((target) => {
    const name = argumentOf(target)
    const value = (args as Record<string, unknown>)[name]
    return [name, typeof target === "string" ? value : entryNames(value, target.by)] as const
  })
  return Object.fromEntries(named.filter(([, value]) => value !== undefined && value !== false))
}

/**
 * An id or a name, a list's first ones and how many more, or a flag that is set; nothing for any
 * other value.
 */
function targetField(value: unknown, mask: Mask): string | undefined {
  if (value === true) return "true"
  if (typeof value === "string") return quoted(value, TEXT_MAX, mask)
  if (!Array.isArray(value)) return undefined
  const ids = value.filter((id): id is string => typeof id === "string")
  const shown = JSON.stringify(ids.slice(0, IDS_MAX).map((id) => clean(id, TEXT_MAX, mask)))
  return ids.length > IDS_MAX ? `${shown}+${ids.length - IDS_MAX}` : shown
}

/** One write tool call as its line names it. */
interface AuditedCall<TArgs> {
  readonly tool: string
  readonly args: TArgs
  readonly audit: WriteAudit<TArgs>
  readonly reference: number
}

/** The audit line of `call`, of the request under way. */
function writeAuditLine<TArgs>(call: AuditedCall<TArgs>, outcome: WriteOutcome): string {
  const { audit } = call
  const mask: Mask = (text) => hooked(() => audit.mask?.(text, call.args) ?? text, WITHHELD)
  const field = (text: string | undefined) =>
    text === undefined ? "-" : quoted(text, TEXT_MAX, mask)
  const args = call.args as Record<string, unknown>
  const parts = [
    `write ${call.tool} ${outcome} ref=${call.reference}`,
    `engine=${field(hooked(() => audit.engine?.(call.args), undefined))}`,
    `caller=${field(getMcpRequestInfo()?.authUserId)}`,
  ]
  for (const [name, value] of Object.entries(namedTargets(audit, call.args))) {
    const target = targetField(value, mask)
    if (target !== undefined) parts.push(`${name}=${target}`)
  }
  const reason = audit.reason === undefined ? undefined : args[audit.reason]
  if (typeof reason === "string") parts.push(`reason=${quoted(reason, REASON_MAX, mask)}`)
  return parts.join(" ")
}

type Handler<TClient, TArgs> = (
  client: TClient,
  args: TArgs,
  ctx?: ServerContext,
) => Promise<unknown>

/** The writes under way, each as what leaves its line with an outcome. */
const openWrites = new Set<(outcome: WriteOutcome) => void>()

/**
 * Leaves the line of every write still under way as `may-have-applied`, once the server stops
 * waiting for them (composed-server.ts, `drain`): each may have reached its engine, and none
 * leaves a second line if its handler still ends.
 */
export function endOpenWrites(): void {
  for (const leaveLine of openWrites) {
    openWrites.delete(leaveLine)
    leaveLine("may-have-applied")
  }
}

interface AuditedTool<TArgs> {
  readonly name: string
  readonly annotations?: ToolAnnotations
  readonly audit?: WriteAudit<TArgs>
}

/**
 * `handler` of a write with its audit line: a reference minted per call, the handler run as that
 * write (`currentOperationReference`), and one line once it failed, or once it answered where
 * `answered` logs, which never changes what it answered. A read's handler as it is. Only what logs
 * its answer is a write under way (`openWrites`): a plan's step sends nothing.
 */
function audited<TClient, TArgs>(
  tool: AuditedTool<TArgs>,
  handler: Handler<TClient, TArgs>,
  answered: "done" | undefined,
): Handler<TClient, TArgs> {
  if (tool.annotations?.readOnlyHint === true) return handler
  const audit = tool.audit ?? {}
  return (client, args, ctx) => {
    const call: AuditedCall<TArgs> = {
      tool: tool.name,
      args,
      audit,
      reference: mintOperationReference(),
    }
    return runAsWrite(call.reference, async () => {
      // Bound to its request, whose caller the line names, also where the server's stop leaves it.
      const leaveLine = AsyncResource.bind((outcome: WriteOutcome) =>
        console.log(writeAuditLine(call, outcome)),
      )
      const isWrite = answered !== undefined
      if (isWrite) openWrites.add(leaveLine)
      let outcome: WriteOutcome | undefined = "failed"
      try {
        const result = await handler(client, args, ctx)
        outcome = answered
        return result
      } catch (error) {
        outcome = hooked(() => failedOutcome(error, audit.refused), "failed")
        throw error
      } finally {
        const hasLine = isWrite && !openWrites.delete(leaveLine)
        if (outcome !== undefined && !hasLine) leaveLine(outcome)
      }
    })
  }
}

/** The handler of a write with its audit line, once it answered or failed. */
export function withWriteAudit<TClient, TArgs>(
  tool: AuditedTool<TArgs>,
  handler: Handler<TClient, TArgs>,
): Handler<TClient, TArgs> {
  return audited(tool, handler, "done")
}

/**
 * The plan step of a destructive or bulk write (write-plan.ts) with the line its write would leave
 * where the step fails: a plan refused as the call itself would be (its engine read-only, say) is
 * `refused`, with the fields of any refused write. A plan that answered writes nothing and leaves
 * no line: only the call with its token does.
 */
export function withPlanAudit<TClient, TArgs>(
  tool: AuditedTool<TArgs>,
  step: Handler<TClient, TArgs>,
): Handler<TClient, TArgs> {
  return audited(tool, step, undefined)
}
