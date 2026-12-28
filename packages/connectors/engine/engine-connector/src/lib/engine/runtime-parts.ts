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
 * `runtime` telling the build that reads through it, wherever it was taken, of each of its reads:
 * that it failed, whoever catches the failure, and on a cluster that it may have taken a count
 * another part of the call read before (`BuildRecord`). The request it sends says so itself.
 */
function watched<R extends ProcessRuntime>(runtime: R): R {
  return new Proxy(runtime, {
    get(target, name) {
      const member: unknown = Reflect.get(target, name, target)
      if (typeof member !== "function") return member
      return (...args: unknown[]): unknown => {
        const answer: unknown = Reflect.apply(member, target, args)
        const build = BuildRecord.current()
        if (!(answer instanceof Promise) || build === undefined) return answer
        build.waitsOn(answer)
        if (target instanceof C8Runtime) build.shares(target)
        return answer
      }
    },
  })
}

/** A part of its own of the cluster's `runtime` of a call (`C8Runtime.part`). */
export function clusterPartOf(runtime: C8Runtime): C8Runtime {
  return watched(runtime.part())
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
 * share (`callRuntimeOf`), each of its reads told to the build that asks for it (`watched`). The
 * part shares what the call read and reads once itself a read another part sent that failed, as it
 * would through a runtime of its own. Any other runtime the call hands on is as it is.
 */
export function partOf(engine: Resolved, runtime?: ProcessRuntime): ProcessRuntime {
  const call = runtime ?? callRuntimeOf(engine)
  if (call instanceof C8Runtime) return clusterPartOf(call)
  return runtime ?? watched(call)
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
