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
 *   one it was caused by, says the write may have left: the transport's `mayHaveApplied`), else
 *   `failed` (an error answer, or no engine reached). A destructive or bulk write's call that only
 *   answers its plan (write-plan.ts) writes nothing and leaves no line; one refused before its
 *   plan answered leaves the line its write would, `refused` by the same rule.
 * - The reference: minted per write, at least 1 and below 2^53, so every JSON writer keeps its
 *   digits (Camunda 8's `operationReference` is an int64 of at least 1). The handler reads it
 *   (`currentOperationReference`) to send it with a cluster write that takes one.
 * - The engine: the one the call goes to, as the tool's `audit.engine` routes it; `-` for none.
 * - The caller: `callerUserId` of the server's own OAuth, read once per request
 *   (request-context.ts); a page's call through the web app reaches `/mcp` with its session's
 *   token and so names the same user. `-` without OAuth.
 * - The ids: the values of the arguments the tool's `audit.targets` names, a list's first 100 and
 *   how many more.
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
import { randomBytes } from "node:crypto"
import type { ServerContext, ToolAnnotations } from "@modelcontextprotocol/server"
import { cut, sanitize } from "./log-text.js"
import { PlanTokenError } from "./plan-token.js"
import { getMcpRequestInfo, runAsWrite } from "./request-context.js"

type WriteOutcome = "done" | "refused" | "may-have-applied" | "failed"

/** What a write tool's audit line names besides the tool, the caller and the outcome. */
export interface WriteAudit<TArgs> {
  /** The arguments that hold the ids the write acts on: the line names theirs, no other's. */
  readonly targets?: readonly (keyof TArgs & string)[]
  /** The argument that holds the write's reason. */
  readonly reason?: keyof TArgs & string
  /** The engine the call goes to by its arguments, as its module routes it. */
  readonly engine?: (args: TArgs) => string | undefined
  /** Whether a failure is the module's refusal: the call was refused before anything was sent. */
  readonly refused?: (error: unknown) => boolean
  /** A text a caller chose with the secrets of the call `args` names masked. */
  readonly mask?: (text: string, args: TArgs) => string
}

/** The longest caller, engine or id the line writes; a reason's is the editors' cap. */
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

/** Whether `error`, or an error it was caused by, says the write may have left. */
function mayHaveApplied(error: unknown, depth = 0): boolean {
  if (typeof error !== "object" || error === null || depth > CAUSES_MAX) return false
  const { mayHaveApplied: flag, cause } = error as { mayHaveApplied?: unknown; cause?: unknown }
  return flag === true || mayHaveApplied(cause, depth + 1)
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

/** An id, or a list's first ids and how many more; nothing for any other value. */
function idsField(value: unknown, mask: Mask): string | undefined {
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
  for (const name of audit.targets ?? []) {
    const ids = idsField(args[name], mask)
    if (ids !== undefined) parts.push(`${name}=${ids}`)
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

interface AuditedTool<TArgs> {
  readonly name: string
  readonly annotations?: ToolAnnotations
  readonly audit?: WriteAudit<TArgs>
}

/**
 * `handler` of a write with its audit line: a reference minted per call, the handler run as that
 * write (`currentOperationReference`), and one line once it failed, or once it answered where
 * `answered` logs, which never changes what it answered. A read's handler as it is.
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
      let outcome: WriteOutcome | undefined = "failed"
      try {
        const result = await handler(client, args, ctx)
        outcome = answered
        return result
      } catch (error) {
        outcome = hooked(() => failedOutcome(error, audit.refused), "failed")
        throw error
      } finally {
        if (outcome !== undefined) console.log(writeAuditLine(call, outcome))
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
