import type { ToolCaller, ToolCallOptions } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_SCREEN_FEED } from "./screens/engine/engine-feed.js"
import { CAUSES_FEED } from "./screens/incidents/incident-reads.js"
import { FIND_FEED } from "./screens/search/search-reads.js"

/**
 * The reads the page makes of every engine at once: the start page's (each engine's engine screen),
 * the search's (what each engine finds) and the incident screen's (each engine's open root
 * incidents by process and cause, a cause's later pages too). A Camunda 7 engine's verdict is none
 * of them: the start page and the incident screen start its read only once the engine's own read
 * answered, never beside it, and an engine's own screen reads it beside its figures.
 */
export const ACROSS_ENGINES: ReadonlySet<string> = new Set([
  ENGINE_SCREEN_FEED,
  FIND_FEED,
  CAUSES_FEED,
])

type Answer = ReturnType<ToolCaller>

/** A call in an engine's lane: what it answers, and the readers still waiting for it. */
interface LaneCall {
  readonly answer: Answer
  /** Aborted once no reader waits any more: unsent, the call leaves the lane; sent, it is aborted. */
  readonly cancel: AbortController
  /** How many readers wait; a reader leaves by its signal, one without a signal never. */
  waiting: number
}

/** One engine's lane: free once its call sent last settled, and its calls queued behind it. */
interface Lane {
  free: Promise<unknown>
  /** The calls not sent yet, by what they ask. */
  readonly queued: Map<string, LaneCall>
}

/**
 * The call `ask` names, queued behind the lane's last: sent with its own signal once the lane is
 * free, never where every reader left it while it waited, so the lane frees as soon as the call
 * before it settled. Once sent, the lane frees when it settles: an aborted call fails at once
 * (the page's caller aborts its request), so the next goes out.
 */
function enqueue(lane: Lane, ask: string, send: (signal: AbortSignal) => Answer): LaneCall {
  const cancel = new AbortController()
  const { signal } = cancel
  const unqueue = () => {
    if (lane.queued.get(ask) === call) lane.queued.delete(ask)
  }
  const call: LaneCall = {
    answer: lane.free.then(() => {
      unqueue()
      signal.throwIfAborted()
      return send(signal)
    }),
    cancel,
    waiting: 0,
  }
  // A call every reader left asks nothing any more: one that asks the same queues anew.
  signal.addEventListener("abort", unqueue)
  lane.queued.set(ask, call)
  lane.free = call.answer.catch(() => undefined)
  return call
}

/** `signal`'s reader of `call`: it waits until its signal aborts; the last to leave cancels it. */
function join(call: LaneCall, signal: AbortSignal | undefined): Answer {
  call.waiting++
  const leave = () => {
    if (--call.waiting === 0) call.cancel.abort(signal?.reason)
  }
  if (signal?.aborted === true) leave()
  else signal?.addEventListener("abort", leave, { once: true })
  return call.answer
}

/**
 * The page's caller with a lane per engine for the reads across engines (`laned`, by the `engine`
 * its arguments name): at most one such call of an engine is under way, the next sent once it
 * settled, answered, failed or aborted. An engine that hangs then holds one of the browser's
 * connections (six per origin over HTTP/1.1), never one per read, so the reads of the other engines
 * get through beside it. A call that asks what a queued one asks (a Try again pressed while the
 * engine still hangs, say) joins it rather than queueing again; one that asks what a sent one asks
 * waits for it and reads anew. A read no reader waits for any more (its signal aborted, the reader
 * moved on: another search, another page) leaves its lane unsent where it was queued, and is
 * aborted where it was sent, so the call behind it goes out at once. Any other call goes out at
 * once.
 */
export function engineLanes(
  callTool: ToolCaller,
  laned: ReadonlySet<string> = ACROSS_ENGINES,
): ToolCaller {
  const lanes = new Map<string, Lane>()
  const laneOf = (engine: string): Lane => {
    const lane = lanes.get(engine) ?? { free: Promise.resolve(), queued: new Map() }
    lanes.set(engine, lane)
    return lane
  }
  return (name, args, options) => {
    const { engine } = args
    if (!laned.has(name) || typeof engine !== "string") return callTool(name, args, options)
    const lane = laneOf(engine)
    // What a call asks, its signal aside: a call queued behind another that asks the same joins it.
    const { signal, ...asked }: ToolCallOptions = options ?? {}
    const ask = JSON.stringify([name, args, asked])
    const call =
      lane.queued.get(ask) ??
      enqueue(lane, ask, (sent) => callTool(name, args, { ...asked, signal: sent }))
    return join(call, signal)
  }
}
