/**
 * The incident mask of every dialect, `IncidentCauses.signature` of @miragon/pulse-engine-core,
 * under the name the family's surfaces read it by: the status triage groups its incidents by it,
 * and the MCP cockpit builds its failure clusters and their route ids from it; `causeKeyOf` builds
 * one cause from it, so `engine_status`, `pulse status` and the cockpit count one cause alike.
 */

import { IncidentCauses } from "@miragon/pulse-engine-core"

/** The longest signature; a stacktrace-sized message is cut. */
export const MESSAGE_SIGNATURE_LENGTH = IncidentCauses.SIGNATURE_LENGTH

/**
 * An incident message without the volatile tokens it knows, so they never split one cause into
 * many groups: lowercased, whitespace runs as one space, UUIDs and hex runs of 16+ characters that
 * stand as a word as `<id>` (one glued to a letter from g to z or an underscore stays, such as the
 * `0x…` of a JVM lambda's address), quoted values as `'<v>'` / `"<v>"`, whole numbers as `<n>`,
 * trimmed and cut at 160 characters. A missing or empty message has the empty signature. The
 * values are route ids of the cockpit's cluster links: a change breaks the links stored in earlier
 * results.
 */
export function messageSignature(message: string | null | undefined): string {
  return IncidentCauses.signature(message ?? "")
}
