/**
 * The screens' floor per engine and caller: a Camunda 7 engine's answers stay each caller's, since
 * under passthrough auth the engine decides per token what a caller may read; a Camunda 8
 * cluster's are every caller's alike (owner decision Q9 of #767), since every caller reads it
 * through the server's one client, so a second caller within 30 s reads nothing again. A failure
 * stays only where the floor keeps it (`keepFailure`, a cluster's list past its cap, Q1 of #941),
 * as an answer does: for 30 s, or until a write on its engine where the floor drops on one.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { dropAfterWrite } from "../../lib/engine/per-engine.js"
import type { ResolvedContractEngine, ResolvedEngine } from "../../lib/engine/resolve-engine.js"
import { SCREEN_FLOOR_MS, screenFloor } from "./screen-floor.js"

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

/** How often two calls read, the second 30 s after the first, whose read still waits its turn. */
async function readsWhileWaiting(ageFromAnswer: boolean): Promise<number> {
  vi.useFakeTimers({ toFake: ["Date"] })
  let answer!: (value: string) => void
  const waits = new Promise<string>((resolve) => {
    answer = resolve
  })
  const read = vi.fn(() => waits)
  const floor = screenFloor<string>({ ageFromAnswer })
  const engine = camunda7()
  const first = floor(engine, {}, read)
  vi.setSystemTime(Date.now() + SCREEN_FLOOR_MS)
  const second = floor(engine, {}, read)
  answer("read")
  await Promise.all([first, second])
  return read.mock.calls.length
}

describe("a floor over a read that waits its engine's turn", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("shares it however long it waits where the floor runs from its answer", async () => {
    expect(await readsWhileWaiting(true)).toBe(1)
  })

  it("reads again past the floor where it runs from the read's start", async () => {
    expect(await readsWhileWaiting(false)).toBe(2)
  })
})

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

/** A failure the floor keeps, as a cluster's list past its cap stands for it here. */
class AtTheCap extends Error {}

/** A floor that keeps `AtTheCap` and drops on a write, over reads that fail as `failure` says. */
function failing(failure: () => Error) {
  const floor = screenFloor<string>({
    dropOnWrite: true,
    keepFailure: (error) => error instanceof AtTheCap,
  })
  let reads = 0
  const read = () => {
    reads++
    return Promise.reject(failure())
  }
  return { read: (engine: ResolvedContractEngine) => floor(engine, {}, read), reads: () => reads }
}

describe("screenFloor: a failed read", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("stays for 30 s where the floor keeps its failure, so a call within them reads nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { read, reads } = failing(() => new AtTheCap("past the cap"))
    const engine = cluster()

    await expect(read(engine)).rejects.toThrow("past the cap")
    await expect(read(engine)).rejects.toThrow("past the cap")
    expect(reads()).toBe(1)

    vi.setSystemTime(Date.now() + SCREEN_FLOOR_MS)
    await expect(read(engine)).rejects.toThrow("past the cap")
    expect(reads()).toBe(2)
  })

  it("goes with a write on its engine, as the floor's answers go", async () => {
    const { read, reads } = failing(() => new AtTheCap("past the cap"))
    const engine = cluster()

    await expect(read(engine)).rejects.toThrow("past the cap")
    dropAfterWrite(engine.backend)
    await expect(read(engine)).rejects.toThrow("past the cap")
    expect(reads()).toBe(2)
  })

  it("is read again on every call where the floor keeps no such failure", async () => {
    const { read, reads } = failing(() => new Error("503 Service Unavailable"))
    const engine = cluster()

    await expect(read(engine)).rejects.toThrow("503")
    await expect(read(engine)).rejects.toThrow("503")
    expect(reads()).toBe(2)
  })
})
