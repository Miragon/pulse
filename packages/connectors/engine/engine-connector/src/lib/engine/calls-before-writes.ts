/**
 * Which tool calls were under way when a write dropped an engine's kept reads (`dropAfterWrite`):
 * what such a call read may be from before the write. It is told by counting the drops, never by a
 * clock, which two of them may share.
 */

import { currentMcpCall } from "@miragon/pulse-widget-shell/server"

/** The time between two drops, named by how many there were before it. */
interface Interval {
  readonly drops: number
}

let now: Interval = { drops: 0 }

/** The interval each call began in; it goes with its last call. */
const beganIn = new WeakMap<object, Interval>()

function intervalOf(call: object): Interval {
  const known = beganIn.get(call)
  if (known !== undefined) return known
  beganIn.set(call, now)
  return now
}

/**
 * Notes that the tool call under way begins, before it reads anything; a call nobody noted counts
 * from its first read of a cache.
 */
export function noteCall(): void {
  const call = currentMcpCall()
  if (call !== undefined) intervalOf(call)
}

/** Counts a drop: its number, which every call under way began before. */
export function noteDrop(): number {
  now = { drops: now.drops + 1 }
  return now.drops
}

/**
 * Where the tool call under way began before the drop of number `drop`, the interval it began in:
 * the calls of one interval may share what they read, since nobody told to check the state after
 * that drop is among them. Else none.
 */
export function intervalBefore(drop: number): object | undefined {
  const call = currentMcpCall()
  if (call === undefined) return undefined
  const interval = intervalOf(call)
  return interval.drops < drop ? interval : undefined
}
