/**
 * What the boot builds of a configured engine of another dialect than the Camunda 7 REST API's
 * (`createEngineRegistry`'s `contractRuntime`): its runtime, and its writes over the same
 * connection where it takes them (a cluster whose profile says `"readOnly": false` on a server
 * with OAuth, #842 S5).
 */
import type {
  IncidentRetries,
  InstanceCancellations,
  ProcessRuntime,
  VariableChanges,
} from "@miragon/pulse-engine-core"

/** An engine of another dialect's runtime for one call, its reads bound to the caller's signal. */
export type ContractRuntime = (signal?: AbortSignal) => ProcessRuntime

/**
 * The writes of an engine of another dialect for one call, over the connection its runtime reads
 * through, each sending `operationReference` (the registrar's for the call, which its audit line
 * names). A write runs to its answer, so it takes no signal.
 */
export type ContractCommands = (
  operationReference: () => number,
) => IncidentRetries & VariableChanges & InstanceCancellations

/** What the boot builds of an engine of another dialect: its runtime, and its writes. */
export interface ContractParts {
  readonly runtime: ContractRuntime
  readonly commands?: ContractCommands
}

/** `built` as its parts, its writes left out where the engine is read-only, whatever was built. */
export function contractPartsOf(
  built: ContractRuntime | ContractParts,
  readOnly: boolean,
): ContractParts {
  const { runtime, commands }: ContractParts =
    typeof built === "function" ? { runtime: built } : built
  return readOnly || commands === undefined ? { runtime } : { runtime, commands }
}
