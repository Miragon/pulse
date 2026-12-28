/**
 * The runtime a part of a call reads through (#767, the follow-up of #827): the call reads a
 * cluster through ONE runtime (`runtimeOf`) and hands it to its parts, each of which reads through a
 * part of its own of it, at the place where it built a runtime of its own before #827.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { BuildRecord } from "./build-record.js"
import { runtimeOf } from "./engine-runtime.js"
import type { RuntimeEngine } from "./resolve-engine.js"

/**
 * A part of its own of the cluster's `runtime` of a call (`C8Runtime.part`). A floor's build takes
 * its part inside the build, which then knows how old the counts are that the part took from another
 * part of the call (`BuildRecord.shares`), so its answer ages from them.
 */
export function clusterPartOf(runtime: C8Runtime): C8Runtime {
  const part = runtime.part()
  BuildRecord.current()?.shares(() => part.sharedSince())
  return part
}

/**
 * The runtime a part of a call reads `engine` through: where the call hands it its `runtime`, a
 * cluster's part of its own (`clusterPartOf`), which shares what the call read (the cluster's
 * version, the diagrams, the versions rows name, the counts) and reads once itself a read another
 * part sent that failed, as it did through a runtime of its own (any other runtime as it is); else
 * a runtime of its own.
 */
export function partOf(
  engine: Parameters<typeof runtimeOf>[0],
  runtime: ProcessRuntime | undefined,
): ProcessRuntime {
  if (runtime === undefined) return runtimeOf(engine)
  return runtime instanceof C8Runtime ? clusterPartOf(runtime) : runtime
}

/**
 * When the oldest count `runtime` took from another part of its call was sent, a cluster's part
 * (`C8Runtime.sharedSince`); never (`Infinity`) where it took none. What the part built names that
 * time where it is older than its own start, and its floor ages from it (this package's CLAUDE.md:
 * a view names the older of its reads), never from its own later start.
 */
export function sharedSince(runtime: ProcessRuntime): number {
  return runtime instanceof C8Runtime ? runtime.sharedSince() : Infinity
}

/**
 * The one runtime the parts of a call read `engine` through together: `runtime` where the call
 * holds one, else, for an engine of the contract (a cluster's), one of the call's own, so its parts
 * share what it reads, the cluster's version among it (#941); none for a Camunda 7 engine, whose
 * parts read through its client.
 */
export function callRuntimeOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime | undefined,
): ProcessRuntime | undefined {
  if (runtime !== undefined || "client" in engine) return runtime
  return runtimeOf(engine)
}
