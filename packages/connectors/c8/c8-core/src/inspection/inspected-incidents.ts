import type { Incident } from "@miragon/pulse-engine-core"
import { IncidentTexts } from "../mapping/incident-texts.js"
import { Present } from "../rest/index.js"
import type { InspectedIncident } from "./inspection-view.js"

export interface IncidentWords<Trace> {
  readonly cutMessage?: (line: string) => string | undefined
  readonly stacktrace?: (text: string) => Trace
}

export class InspectedIncidents {
  static byTime(incidents: readonly Incident[]): Incident[] {
    return [...incidents].sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
    )
  }

  static of<Trace>(
    incident: Incident,
    instanceId: string,
    words: IncidentWords<Trace>,
  ): InspectedIncident<Trace> {
    return {
      id: incident.id,
      type: incident.type,
      activityId: incident.elementId,
      ...Present.fields({
        processInstanceId: incident.instanceId === instanceId ? undefined : incident.instanceId,
        ...InspectedIncidents.messageOf(incident, words),
        jobId: incident.job?.id,
      }),
      since: incident.createdAt,
      ...InspectedIncidents.stacktraceOf(incident, words),
    }
  }

  private static messageOf<Trace>(
    { message, details }: Incident,
    { cutMessage = (line) => line }: IncidentWords<Trace>,
  ): Pick<InspectedIncident<Trace>, "message" | "rootCause"> {
    const shown = cutMessage(InspectedIncidents.firstLine(message))
    const cause = details?.rootCause
    const said = shown !== undefined && cause === IncidentTexts.flat(shown)
    return Present.fields({ message: shown, rootCause: said ? undefined : cause })
  }

  private static stacktraceOf<Trace>(
    { message, details }: Incident,
    { stacktrace }: IncidentWords<Trace>,
  ): Pick<InspectedIncident<Trace>, "stacktrace"> {
    const text = details?.text ?? message
    return stacktrace === undefined || text.trim() === InspectedIncidents.firstLine(message).trim()
      ? {}
      : { stacktrace: stacktrace(text) }
  }

  private static firstLine(text: string): string {
    return text.split(/\r?\n/, 1)[0] ?? ""
  }
}
