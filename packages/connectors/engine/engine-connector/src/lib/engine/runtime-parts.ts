/**
 * The runtime a part of a call reads through (#767, the follow-up of #827): a feed or a tool reads
 * an engine through ONE runtime, the outermost build's (`callRuntimeOf`), and each of its parts
 * through a part of its own of it, so what one part read of a cluster the others do not read again.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { BuildRecord } from "./build-record.js"
import { runtimeOf } from "./engine-runtime.js"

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

/** An engine as a call resolved it: what `runtimeOf` builds its runtime of. */
type Resolved = Parameters<typeof runtimeOf>[0]

/**
 * The runtime the builds under way read `engine` through together (`BuildRecord.runtimeBy`), so they
 * share what they read of a cluster (its version, the diagrams, the versions rows name, the
 * counts); outside any build a runtime of its own. It goes with the outermost build, which only
 * reads: a call that writes between two builds never gets a count from before its own write.
 */
function callRuntimeOf(engine: Resolved): ProcessRuntime {
  const build = () => runtimeOf(engine)
  const key = "client" in engine ? engine.client : engine.backend
  return BuildRecord.current()?.runtimeBy(key, build) ?? build()
}

/**
 * The runtime a part of a call reads `engine` through: a cluster's part of its own
 * (`clusterPartOf`) of `runtime` where the call hands it one, else of the one the builds under way
 * share (`callRuntimeOf`). The part shares what the call read and reads once itself a read another
 * part sent that failed, as it would through a runtime of its own. Any other runtime as it is.
 */
export function partOf(engine: Resolved, runtime?: ProcessRuntime): ProcessRuntime {
  const call = runtime ?? callRuntimeOf(engine)
  return call instanceof C8Runtime ? clusterPartOf(call) : call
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
