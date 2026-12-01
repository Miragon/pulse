/**
 * The screens' floor per engine and caller: a Camunda 7 engine's answers stay each caller's, since
 * under passthrough auth the engine decides per token what a caller may read; a Camunda 8
 * cluster's are every caller's alike (owner decision Q9 of #767), since every caller reads it
 * through the server's one client, so a second caller within 30 s reads nothing again.
 */

import { describe, expect, it } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import type { ResolvedContractEngine, ResolvedEngine } from "../../lib/engine/resolve-engine.js"
import { screenFloor } from "./screen-floor.js"

/** `call` as the caller `user`, signed in with a token of its own. */
const as = <T>(user: string, call: () => Promise<T>) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, call)

/** A Camunda 7 engine as a call resolves it: what the floor keeps it by is its client's interceptors. */
const camunda7 = () =>
  ({ client: { interceptors: {} } as unknown as Client, engineId: "c7" }) as ResolvedEngine

/** A Camunda 8 cluster as a call resolves it: what the floor keeps it by is its backend. */
const cluster = () =>
  ({ dialect: "c8", engineId: "c8", backend: {} }) as unknown as ResolvedContractEngine

/** A floor whose reads count, each answer naming its read. */
function counted() {
  const floor = screenFloor<string>()
  let reads = 0
  const read = () => {
    reads++
    return Promise.resolve(`read ${String(reads)}`)
  }
  return {
    readAs: (user: string, engine: ResolvedEngine | ResolvedContractEngine) =>
      as(user, () => floor(engine, {}, read)),
    reads: () => reads,
  }
}

describe("screenFloor", () => {
  it("keeps a Camunda 7 engine's answer for its caller alone", async () => {
    const { readAs, reads } = counted()
    const engine = camunda7()
    expect(await readAs("ada", engine)).toBe("read 1")
    expect(await readAs("ada", engine)).toBe("read 1")
    expect(await readAs("bob", engine)).toBe("read 2")
    expect(reads()).toBe(2)
  })

  it("keeps a cluster's answer for every caller, who read it through the server's one client", async () => {
    const { readAs, reads } = counted()
    const engine = cluster()
    expect(await readAs("ada", engine)).toBe("read 1")
    expect(await readAs("bob", engine)).toBe("read 1")
    expect(await readAs("cy", engine)).toBe("read 1")
    expect(reads()).toBe(1)
    // Another cluster reads its own.
    expect(await readAs("ada", cluster())).toBe("read 2")
  })
})
