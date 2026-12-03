/**
 * The runtime a part of a call reads through (#767, the follow-up of #827): the call reads a
 * cluster through ONE runtime (`runtimeOf`) and hands it to its parts, each of which reads through a
 * part of its own of it, at the place where it built a runtime of its own before #827.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { runtimeOf } from "./engine-runtime.js"

/**
 * The runtime a part of a call reads `engine` through: where the call hands it its `runtime`, a
 * cluster's part of its own (`C8Runtime.part`), which shares what the call read (the cluster's
 * version, the diagrams, the versions rows name, the counts) and reads once itself a read another
 * part sent that failed, as it did through a runtime of its own (any other runtime as it is); else
 * a runtime of its own.
 */
export function partOf(
  engine: Parameters<typeof runtimeOf>[0],
  runtime: ProcessRuntime | undefined,
): ProcessRuntime {
  if (runtime === undefined) return runtimeOf(engine)
  return runtime instanceof C8Runtime ? runtime.part() : runtime
}
