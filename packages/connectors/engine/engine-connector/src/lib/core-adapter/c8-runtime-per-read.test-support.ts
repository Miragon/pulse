/**
 * The server's runtime of an engine as the connector's Camunda 8 engine suite reads it
 * (c8-runtime.engine.test.ts): a runtime of its own for every read, as the server builds one per
 * call (`runtimeOf`). A cluster's runtime shares a count only among the reads of the tool call it
 * was built in, and one built outside any call, as here, shares none
 * (engine-runtime.c8-calls.test.ts), so a read after the tenant world's seeding reads anew either
 * way; the suite reads as the server does all the same.
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"

/** A method of a runtime, called on the runtime it belongs to. */
type Method = (...args: unknown[]) => unknown

/** A runtime that reads each of its asks through a runtime of its own, the one `build` gives. */
export function runtimePerRead(build: () => ProcessRuntime): ProcessRuntime {
  return new Proxy(build(), {
    get: (shape, key) => {
      if (typeof Reflect.get(shape, key) !== "function") return undefined
      return (...args: unknown[]) => {
        const runtime = build()
        return Reflect.apply(Reflect.get(runtime, key) as Method, runtime, args)
      }
    },
  })
}
