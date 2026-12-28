/** What the tests of floor.ts share: engines without a wire, a clock and reads that wait. */

import { vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { EngineRequestError } from "./engine-error.js"
import { type Camunda7, floor, type Floor, type Reading } from "./floor.js"
import {
  type EngineRegistry,
  resolveRuntimeEngine,
  type ResolvedContractEngine,
} from "./resolve-engine.js"

export const T0 = Date.UTC(2026, 11, 1)

/** Sets the clock to `seconds` past `T0`. */
export const at = (seconds: number): void => {
  vi.setSystemTime(T0 + seconds * 1000)
}

/** The instant `seconds` past `T0`. */
export const instant = (seconds: number): Date => new Date(T0 + seconds * 1000)

/** A Camunda 7 engine of its own, which sends nothing. */
export const camunda7 = (): Camunda7 => ({ client: { interceptors: {} } as unknown as Client })

/** A cluster of its own whose runtime reads by `reads`, and how often it built one. */
export function clusterOver(reads: Partial<ProcessRuntime> = {}) {
  const runtime = vi.fn(() => reads as ProcessRuntime)
  return {
    engine: {
      engineId: "c8",
      dialect: "c8",
      backend: { runtime },
    } as unknown as ResolvedContractEngine,
    runtimes: runtime,
  }
}

/** `read` as the call of `user` with the bearer token `token`. */
export const as = <T>(user: string, read: () => Promise<T>, token = user): Promise<T> =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${token}` }, read)

export function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const failure = (kind: "http" | "cancelled", httpStatus?: number, type?: string) =>
  new EngineRequestError(kind, { kind, engineMessage: kind, engineId: "a", httpStatus, type })

/** The caller's cancellation as a read of it fails. */
export const cancellation = () => failure("cancelled")
export const CANCELLED = cancellation()
export const refused = (status: number): Promise<never> => Promise.reject(failure("http", status))
export const missing = (): Promise<never> =>
  Promise.reject(failure("http", 404, "InvalidRequestException"))

/** Asks a floor of the engine `registry` names `id`, which answers how often that engine was read. */
export function readsOf(registry: EngineRegistry): (id: string) => Promise<number> {
  const reads = new Map<string, number>()
  const counted = floor(({ engine: { engineId } }: Reading) => {
    const read = (reads.get(engineId) ?? 0) + 1
    reads.set(engineId, read)
    return Promise.resolve(read)
  })
  return (id) => counted(resolveRuntimeEngine(id, registry))
}

/** Whether `floor` keeps its answer of no arguments on `engine` at `seconds` past `T0`. */
export function keepsAt<On extends Camunda7 | ResolvedContractEngine>(
  floor: Floor<On, undefined, unknown>,
  engine: On,
  seconds: number,
): boolean {
  at(seconds)
  return floor.peek(engine) !== undefined
}
