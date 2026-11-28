import { hashKey, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query"
import type { ToolResult } from "../protocol/tool-result.js"
import type { ToolCallOptions } from "./view-host.js"

/** What TanStack hands a read's fetcher: the query client, the read's key and its signal. */
export interface ReadContext {
  readonly client: QueryClient
  readonly queryKey: QueryKey
  readonly signal: AbortSignal
}

/** How a read sends its call: with the signal the call is aborted by. */
type Send = (options: ToolCallOptions) => Promise<ToolResult>

/** A read's call under way: what it answers, and how a read that takes it over follows it. */
interface ReadCall {
  readonly answer: Promise<ToolResult>
  /** `signal`'s read follows the call: a pending abort is off, and that read's signal aborts it. */
  readonly follow: (signal: AbortSignal) => void
}

/** The calls whose read's last reader left in this macrotask, by the read's query. */
const leftCalls = new WeakMap<Query, ReadCall>()

/** `send`'s call for the read of `query`, held one macrotask once its last reader left. */
function sendRead(send: Send, query: Query | undefined): ReadCall {
  const cancel = new AbortController()
  let leaving: ReturnType<typeof setTimeout> | undefined
  const abort = (reason: unknown) => {
    if (query !== undefined && leftCalls.get(query) === call) leftCalls.delete(query)
    cancel.abort(reason)
  }
  const call: ReadCall = {
    answer: send({ signal: cancel.signal }),
    follow: (reader) => {
      clearTimeout(leaving)
      const leave = () => {
        // A read still observed (a refetch that starts over, a cancel) aborts its call at once.
        if (query?.getObserversCount() !== 0) {
          abort(reader.reason)
          return
        }
        leftCalls.set(query, call)
        leaving = setTimeout(abort, 0, reader.reason)
      }
      reader.addEventListener("abort", leave, { once: true })
      const done = () => reader.removeEventListener("abort", leave)
      void call.answer.then(done, done)
    },
  }
  return call
}

/**
 * The call of the read `context` names, `send`'s, aborted by the read's signal: at once where the
 * read is still observed (a refetch that starts over, a cancel). A read whose last reader left,
 * which TanStack cancels, holds its call under way one macrotask: a read of the same key that
 * starts meanwhile takes it over, so a drill or Back from one screen into another that reads the
 * same (React unmounts the one and mounts the other in one go) sends no second call. Else the call
 * is aborted then and frees what it held (an engine's lane, a connection).
 */
export function readCall(
  send: Send,
  { client, queryKey, signal }: ReadContext,
): Promise<ToolResult> {
  const query = client.getQueryCache().get(hashKey(queryKey))
  const call = (query && leftCalls.get(query)) ?? sendRead(send, query)
  if (query) leftCalls.delete(query)
  call.follow(signal)
  return call.answer
}
