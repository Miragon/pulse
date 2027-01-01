import { decodeToolResult } from "../protocol/tool-result.js"
import { classifyError, type ErrorKind, fieldOf } from "./describe-error.js"
import { thrownText } from "./thrown-text.js"
import type { ViewHost } from "./view-host.js"

/** Every other kind names who refused the call, which then ran nothing. */
const UNANSWERED: ReadonlySet<ErrorKind> = new Set(["timeout", "unreachable", "failed", "unknown"])

/** The code of a call that found no host to send it. */
export const NOT_SENT_CODE = "NOT_CONNECTED"

/** JSON-RPC's invalid request, unknown method and invalid params: refused before the tool ran. */
const REFUSED_CODES: ReadonlySet<unknown> = new Set([-32600, -32601, -32602])

/** The server SDK's failure, in the code of invalid params, of an answer the tool gave after it ran. */
const BAD_ANSWER = "Invalid tools/call result"

/** What the MCP SDK says, without a code, of a request it has no connection to send on. */
const NOT_CONNECTED = /\bNot connected$/

/** Whether the call surely ran nothing: it was refused, or never sent. */
function ranNothing(thrown: unknown): boolean {
  const code = fieldOf(thrown, "code")
  const text = thrownText(thrown) ?? ""
  return (
    code === NOT_SENT_CODE ||
    NOT_CONNECTED.test(text) ||
    (REFUSED_CODES.has(code) && !text.includes(BAD_ANSWER)) ||
    !UNANSWERED.has(classifyError(thrown).kind)
  )
}

/**
 * `thrown`, as one that says the write may have run unless it surely ran nothing. The mark goes on
 * a copy, since the SDK fails every open call, reads too, with one error where the host closes.
 */
function unanswered(thrown: unknown): Error {
  const mayHaveApplied = !ranNothing(thrown)
  if (thrown instanceof Error && !mayHaveApplied) return thrown
  const copy = new Error(thrownText(thrown) ?? String(thrown), { cause: thrown })
  return Object.assign(copy, typeof thrown === "object" ? thrown : {}, { mayHaveApplied })
}

/**
 * A write's call, its answer decoded: the one way a widget sends a write. A call that fails without
 * an answer (the view stops waiting after a minute, the host loses the server) may have run, since
 * the server goes on with what it sent the engine, so its failure says so (`describeError`'s "may
 * have worked"), never to try again at once, which would run it twice. A tool's own `isError`
 * answer says in its words whether it may have. It takes no signal: a write sent is never cancelled.
 */
export async function writeCall<T>(
  callTool: ViewHost["callTool"],
  tool: string,
  args: object,
): Promise<T> {
  const answer = await callTool(tool, args).catch((thrown: unknown) => {
    throw unanswered(thrown)
  })
  return decodeToolResult<T>(answer)
}
