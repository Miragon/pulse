import {
  READ_FAILURE_TONES,
  type ReadFailure,
  type ToneVariant,
  VERDICT_TONES,
} from "@miragon/pulse-ui"
import { describeError, isSessionEnded } from "@miragon/pulse-widget-shell/widgets"
import type { EngineHealthStatus } from "../../view-models.js"

/**
 * c7-core's one live verdict as a tone: the overview's badge and the engine's dot on the
 * landing and the fleet view, so one engine never shows two states; the kit's table
 * (`VERDICT_TONES`), which the web app's engine screen and start page read too. An engine that
 * runs without a problem is the table's `healthy`, neutral as a process is: never a green
 * "healthy".
 */
export const VERDICT_TONE: Readonly<Record<EngineHealthStatus, ToneVariant>> = VERDICT_TONES

/**
 * Why an engine's live health could not be read, as the landing and the cross-engine view's rows
 * name it (#322 U15) and the overview's hand-off asks it, in the kit's one name of a failed read
 * (`ReadFailure`, toned by `READ_FAILURE_TONES`): a profile the server refused
 * (ENGINE_PROFILE_REFUSED: it never asks that engine, so only the operator can fix it), an engine
 * that answered but refused the server's login (HTTP 401, its credentials, or 403, its access:
 * describeError's kinds and words), or one that did not answer as asked. Only the last is
 * unreachable; an engine that sends a 401 runs. A page whose session ended reached no engine
 * (`isSessionEnded`): its failure says nothing about one, so it is none of these (null), and the
 * page's frame says the session ended.
 */
export function readFailureOf(error: unknown): ReadFailure | null {
  if (isSessionEnded(error)) return null
  const { kind } = describeError(error, undefined)
  if (kind === "profileRefused") return "refused"
  if (kind === "unauthorized" || kind === "forbidden") return kind
  return "unreachable"
}

/** Whether a state is a failed read, one `READ_FAILURE_TONES` tones. */
export function isReadFailure(kind: string): kind is ReadFailure {
  return Object.hasOwn(READ_FAILURE_TONES, kind)
}
