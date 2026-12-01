import type { ElementId } from "./ids.js"
import type { Incident } from "./read-models.js"

export interface IncidentCause {
  readonly elementId: ElementId
  readonly type: string
  readonly signature: string
  readonly key: string
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
const HEX_RUN = /\b[0-9a-f]{16,}\b/g
const SINGLE_QUOTED = /'[^']*'/g
const DOUBLE_QUOTED = /"[^"]*"/g
const NUMBER = /\b\d+\b/g
const KEY_SEPARATOR = "::"

export class IncidentCauses {
  static readonly SIGNATURE_LENGTH = 160

  static of(incident: Pick<Incident, "elementId" | "type" | "message">): IncidentCause {
    const signature = IncidentCauses.signature(incident.message)
    return {
      elementId: incident.elementId,
      type: incident.type,
      signature,
      key: [incident.elementId, incident.type, signature].join(KEY_SEPARATOR),
    }
  }

  static signature(message: string): string {
    return message
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(UUID, "<id>")
      .replace(HEX_RUN, "<id>")
      .replace(SINGLE_QUOTED, "'<v>'")
      .replace(DOUBLE_QUOTED, '"<v>"')
      .replace(NUMBER, "<n>")
      .trim()
      .slice(0, IncidentCauses.SIGNATURE_LENGTH)
  }
}
