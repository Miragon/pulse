/**
 * The engine contract's runtime of the engine a call resolved: a Camunda 7 engine's
 * (`resolveEngine`/`withEngine`, or `resolveRuntimeEngine`) is c7-core's `C7Runtime` over the
 * connector's engine port, its failures read by `runtimeErrorOf`; an engine of another dialect
 * (`resolveRuntimeEngine` alone) brings its own, bound to the call's signal: a Camunda 8 engine's
 * is c8-core's `C8Runtime` over the transport of its connection (`c8RuntimeOf`), its failures in
 * the server's Camunda 8 words (c8-errors.ts). Built per call on what the call resolved, like the
 * port (invariant 2): never cached. A Camunda 7 runtime reads each diagram (its own, the calls of a
 * version, the call activities of its element statistics) through the one XML cache
 * (`fetchDefinitionXml`), which keeps it per engine and caller across calls. A Camunda 8 engine
 * that takes writes has c8-core's `C8Commands` beside its runtime, over the same connection
 * (`c8CommandsOf`, #842 S5).
 */

import type { Client } from "@miragon/pulse-c7-client"
import { C7Runtime, VARIABLE_COUNT_MOST } from "@miragon/pulse-c7-core/runtime"
import { C8Commands, C8Runtime } from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { currentMcpCall } from "@miragon/pulse-widget-shell/server"
import type { EngineAuth, EngineClientSettings, EngineEntry } from "../../engine-provider.js"
import { fetchDefinitionXml } from "../bpmn/definition-xml.js"
import { enginePortFor, noneIfMissing } from "../core-adapter/engine-port.js"
import { type C8Auth, type C8Connection, createC8Connection } from "./c8-connection.js"
import { c8WordsOf } from "./c8-errors.js"
import type {
  ContractCommands,
  ContractParts,
  ContractRuntime,
  ResolvedContractEngine,
  ResolvedEngine,
} from "./resolve-engine.js"
import { runtimeErrorOf } from "./runtime-errors.js"

/**
 * A version's diagram through the one XML cache under `client`: none for a version the engine does
 * not know (a missing resource, which the cache does not keep), any other failure as it is.
 */
async function cachedDiagramXml(client: Client, definitionId: string): Promise<string | undefined> {
  return (await noneIfMissing(fetchDefinitionXml(client, definitionId))) ?? undefined
}

/**
 * The runtime of the Camunda 7 REST API, over the client of one call: a count by variable
 * conditions a lower bound past `VARIABLE_COUNT_MOST` (#980), since the server's callers share
 * the engine.
 */
const RUNTIMES = {
  c7: (client: Client): C7Runtime =>
    C7Runtime.over(enginePortFor(client), {
      failureOf: runtimeErrorOf,
      diagramXml: (definitionId) => cachedDiagramXml(client, definitionId),
      variableCountMost: VARIABLE_COUNT_MOST,
    }),
} as const

/**
 * The runtime of the Camunda 7 REST API over `client`, the client a Camunda 7 call resolved, with
 * its read beyond the contract (the counts on a diagram with the jobs without retries).
 */
export function c7RuntimeOf(client: Client): C7Runtime {
  return RUNTIMES.c7(client)
}

/**
 * The runtime of `engine`: C7Runtime over the client its call resolved, else its backend's own.
 * It is that call's runtime, bound to its signal. A cluster's shares a count only among the reads
 * of the tool call it was built in (`c8RuntimeOf`), so one kept past it reads every count anew. It
 * tells no floor that a read failed, so what a floor keeps is read through `partOf`
 * (runtime-parts.ts), which its `Reading` hands it.
 */
export function runtimeOf(
  engine:
    | Pick<ResolvedEngine, "client">
    | Pick<ResolvedEngine, "client" | "provider">
    | ResolvedContractEngine,
): ProcessRuntime {
  if ("client" in engine) return RUNTIMES.c7(engine.client)
  return engine.backend.runtime(engine.signal)
}

/**
 * The runtime of a Camunda 8 engine for one call: c8-core's `C8Runtime` over the transport of its
 * connection (built once at boot), each request aborting with the call's signal. It reads for the
 * tool call it was built in (`currentMcpCall`, which the boot opens around each tool call), so the
 * parts of that call that read through it share each count it reads (a statistics, a count of
 * instances, incidents, jobs or open user tasks, a version's element statistics, a process's
 * versions): the call reads each once, and the next call reads them anew. A read from outside that call (a runtime kept past
 * it, read in a later call or outside any) or through a runtime built outside any call shares no
 * count and reads it anew, so no change (a deployment, an instance that ended) hides behind an
 * earlier call's count. The work a call started that is still out when it answered stays in that
 * call and serves no other.
 */
export function c8RuntimeOf(connection: C8Connection): ContractRuntime {
  const wordsOf = c8WordsOf(connection)
  return (signal) =>
    C8Runtime.over(connection.transport(signal), { wordsOf, currentCall: currentMcpCall })
}

/** The sign-in of a Camunda 8 engine: the profiles refuse every other auth type at configuration. */
function c8AuthOf(engineId: string, auth: EngineAuth = { type: "none" }): C8Auth {
  const { type } = auth
  if (type === "none" || type === "basic" || type === "clientCredentials") return { ...auth, type }
  throw new Error(
    `Engine "${engineId}" is a Camunda 8 engine, which the server never signs in to with ${type}`,
  )
}

/**
 * The writes of a Camunda 8 engine for one call: c8-core's `C8Commands` over the transport of its
 * connection, without the caller's signal (a write runs to its answer), each write sending
 * `operationReference`, its failures in the server's Camunda 8 words as its reads'.
 */
export function c8CommandsOf(connection: C8Connection): ContractCommands {
  const wordsOf = c8WordsOf(connection)
  return (operationReference) =>
    C8Commands.over(connection.transport(), { wordsOf, operationReference })
}

/**
 * The runtime of a configured engine of another dialect than the Camunda 7 REST API's, built once
 * at boot (`createEngineRegistry`'s `contractRuntime`): today Camunda 8's, over a connection of
 * its own with the profile's sign-in and deadline, else `settings`', which refuses every write
 * unless `settings` says `readOnly: false`; then its writes go over the same connection.
 */
export function contractRuntimeOf(
  entry: EngineEntry,
  settings: Pick<EngineClientSettings, "timeoutMs" | "readOnly"> = {},
): ContractParts {
  const auth = c8AuthOf(entry.id, entry.auth)
  const timeoutMs = entry.timeoutMs ?? settings.timeoutMs
  const connection = createC8Connection(entry, auth, { timeoutMs, readOnly: settings.readOnly })
  const runtime = c8RuntimeOf(connection)
  return settings.readOnly === false ? { runtime, commands: c8CommandsOf(connection) } : { runtime }
}
