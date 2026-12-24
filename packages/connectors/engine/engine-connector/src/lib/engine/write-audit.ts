/**
 * What a write's audit line (widget-shell's write-audit.ts) reads of the engine module on either
 * dialect: the engine a call goes to, which failures are Pulse's refusals before sending, and the
 * request's credential masked in every text a caller chose, by the transport's rule.
 */
import { maskSecrets, secretForms } from "@miragon/pulse-http"
import { getMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { WorkflowToolError } from "../core-adapter/workflow-errors.js"
import { EngineRequestError } from "./engine-error.js"
import { refusedContractWrite } from "./runtime-errors.js"
import {
  backendFor,
  EngineDialectNotServedError,
  EngineNotSelectedError,
  EngineProfileRefusedError,
  EngineReadOnlyError,
  type EngineRegistry,
  UnknownEngineError,
} from "./resolve-engine.js"

/**
 * The engine a call goes to by `backendFor`'s precedence, a refused profile's included, else the
 * one it names (an unknown id, or none where no engine is selected).
 */
export function auditedEngineId(
  override: string | undefined,
  registry: EngineRegistry,
): string | undefined {
  try {
    return backendFor(override, registry).engineId
  } catch (e) {
    return e instanceof EngineProfileRefusedError ? e.engineId : override
  }
}

/** The routing's and the call-time net's refusals (served-engines.ts): nothing was sent. */
const REFUSALS = [
  EngineNotSelectedError,
  UnknownEngineError,
  EngineProfileRefusedError,
  EngineDialectNotServedError,
  EngineReadOnlyError,
]

/**
 * The Authorization header of the request under way where it is a credential: the server's own
 * OAuth verified it for the caller the line names, or `engineId` takes the caller's token
 * (passthrough) and so received it. Else it went nowhere, and masking it would let a caller choose
 * what its own line hides.
 */
function requestCredential(
  engineId: string | undefined,
  registry: EngineRegistry,
): string | undefined {
  const info = getMcpRequestInfo()
  if (info?.authUserId !== undefined) return info.authorization
  const engine = registry.engines.find(({ id }) => id === engineId)
  return engine?.auth?.type === "passthrough" ? info?.authorization : undefined
}

/**
 * `text` with the request's credential (the header, and the token alone) masked as the transport
 * masks a request's secrets (`maskSecrets`), in each encoding, for a call to `engineId`.
 */
export function maskRequestCredential(
  text: string,
  engineId: string | undefined,
  registry: EngineRegistry,
): string {
  const authorization = requestCredential(engineId, registry)
  return maskSecrets(text, secretForms([authorization, authorization?.replace(/^\S+\s+/, "")]))
}

/**
 * Whether `error` is Pulse's refusal of a write before sending it: the net's, the transport's (a
 * read-only connection, a request or credential it cannot send), an id the engine's dialect gives
 * nothing (INVALID_SELECTION) or a write the engine contract's tool error says was refused (an
 * incident a retry cannot clear). A write that reached no engine (no connection, DNS, TLS) is no
 * refusal but a failure.
 */
export function refusedBeforeSending(error: unknown): boolean {
  if (error instanceof EngineRequestError) return error.kind === "refused"
  if (error instanceof WorkflowToolError) return error.code === "INVALID_SELECTION"
  return refusedContractWrite(error) || REFUSALS.some((refusal) => error instanceof refusal)
}
