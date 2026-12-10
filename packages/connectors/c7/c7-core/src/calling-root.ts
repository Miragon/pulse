/**
 * The root of a called instance on Camunda 7 (#842 S8): the instance at the top of its call
 * chain, which a contract cancel names when it refuses a called instance, as a Camunda 8 cluster
 * refuses one and names its root. Read in the runtime, one level a round over
 * `GET /process-instance?subProcessInstance=<id>` (the instance that called it), so it works
 * without history and on every engine of the family; at most `MAX_LEVELS` rounds, as the instance
 * tree reads at most ten levels (tree.ts).
 */

import type { EnginePort } from "./port.js"
import { str } from "./records.js"

const MAX_LEVELS = 10

/** The instance that called `id`, or undefined for a root, an ended or an unknown instance. */
async function callerOf(port: EnginePort, id: string): Promise<string | undefined> {
  const callers = await port.list("getProcessInstances", { subProcessInstance: id }, 1)
  return str(callers.items[0], "id")
}

/**
 * The root instance of the running instance `id`, or undefined where nothing called it (a root,
 * and an instance the runtime does not hold). A chain deeper than ten levels names the tenth
 * caller, which is no root: the refusal still names an instance above it.
 */
export async function callingRoot(port: EnginePort, id: string): Promise<string | undefined> {
  let root: string | undefined
  for (let level = 0; level < MAX_LEVELS; level++) {
    const caller = await callerOf(port, root ?? id)
    if (caller === undefined) return root
    root = caller
  }
  return root
}
