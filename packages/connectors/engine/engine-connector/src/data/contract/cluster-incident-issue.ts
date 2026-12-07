/**
 * engine_format_incident_issue on a Camunda 8 cluster (#841 M4): the ticket draft of an open
 * incident, built as Camunda 7's (`buildIncidentIssuePayload`) from what the engine contract reads:
 * the incident by its key with its version (`getIncident`), its text where the incident carries
 * none (`getIncidentDetails`), the business key of its instance (`searchInstances` by the
 * instance's key) and Operate's address where the profile names `cockpitUrl`, never a link below it
 * (the provider builds none). Every incident a cluster answers is a root incident, so it is its own
 * root cause. A Camunda 7 incident's id is refused before anything is read (the dialect's rule,
 * `dialectArgumentsOf`); a key the contract reads no open incident by is refused too, as unknown
 * where the cluster gives no text for it either, else as none the cluster lists open (resolved, not
 * yet open, or of a version the cluster no longer answers: the contract does not say which), each
 * saying where the open ones are listed. A cluster keeps no stacktrace apart from the incident's
 * text, a worker's whole error text, a Java stack trace often: the draft takes its first line as the
 * message and the whole text as the stacktrace where it says more, as engine_inspect_process_instance
 * gives it, condensed and bounded as Camunda 7's; a text of one line has none, named in `unread`, as
 * is a business key the search did not list. Read anew each call, as an instance's reads are.
 */

import {
  type Incident,
  IncidentId,
  type IncidentDetails,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { webAppUrlOf } from "../../lib/engine/cockpit-url.js"
import { dialectArgumentsOf } from "../../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { boundFailureText } from "../../lib/mcp/failure-text.js"
import {
  buildIncidentIssuePayload,
  type IncidentIssuePayload,
  NO_VALUE,
} from "../../lib/mcp/incident-issue-draft.js"

/** The draft of a cluster's incident, and what of the draft it could not read. */
export interface ClusterIncidentIssue extends IncidentIssuePayload {
  readonly unread: readonly string[]
}

/** Where the model finds an open incident's key, for every refusal to name. */
const OPEN_ONES = "engine_get_screen with screen incidents lists the open ones."

/** A draft the call cannot have of the incident its key names. */
class IncidentIssueRefusedError extends Error {
  constructor(
    readonly code: "INVALID_SELECTION" | "UNKNOWN_INCIDENT" | "INCIDENT_NOT_OPEN",
    message: string,
  ) {
    super(message)
    this.name = "IncidentIssueRefusedError"
  }
}

/**
 * The refusal of a key the contract reads no open incident by: unknown where the cluster gives no
 * text for it either, else none it lists open, each reason it may have named, since the contract
 * names none.
 */
async function notOpen(runtime: ProcessRuntime, incidentId: string, engineId: string) {
  const details = await runtime.getIncidentDetails(IncidentId(incidentId))
  return details === undefined
    ? new IncidentIssueRefusedError(
        "UNKNOWN_INCIDENT",
        `Incident "${incidentId}" is not on engine "${engineId}": the cluster knows no incident with this key. ${OPEN_ONES}`,
      )
    : new IncidentIssueRefusedError(
        "INCIDENT_NOT_OPEN",
        `Incident "${incidentId}" on engine "${engineId}" is none the cluster lists open: it is resolved, not yet open, or of a version the cluster no longer answers, so no ticket is drafted for it. ${OPEN_ONES}`,
      )
}

/** The business key of `incident`'s instance: `NO_VALUE` where it holds none, null where unlisted. */
async function businessKeyOf(runtime: ProcessRuntime, incident: Incident) {
  const page = await runtime.searchInstances({ instanceIds: [incident.instanceId] }, { limit: 1 })
  const instance = page.items.find(({ id }) => id === incident.instanceId)
  return instance === undefined ? null : (instance.businessKey ?? NO_VALUE)
}

/** The first line of a text. */
const firstLine = (text: string): string => text.split(/\r?\n/, 1)[0] ?? ""

/**
 * The incident's words as the draft takes them: its message's first line, bounded, and its whole
 * text as the stacktrace where it says more than that line, none where it does not.
 */
function wordsOf(incident: Incident, details: IncidentDetails | undefined) {
  const message = firstLine(incident.message)
  const text = details?.text ?? incident.message
  const more = text.trim() !== message.trim()
  return { message: boundFailureText(message), stacktrace: more ? text : null }
}

/** The draft of the open incident `incidentId` on `engine` for `repository`. */
export async function clusterIncidentIssue(
  engine: ResolvedContractEngine,
  incidentId: string,
  repository: string | null,
): Promise<ClusterIncidentIssue> {
  const dialect = dialectArgumentsOf(engine)
  if (!dialect.incidentId(incidentId)) {
    throw new IncidentIssueRefusedError(
      "INVALID_SELECTION",
      `incidentId "${incidentId}" is no incident on engine "${engine.engineId}": it takes ${dialect.incidentIdIs}, the id of an incident's row. ${OPEN_ONES}`,
    )
  }
  const runtime = runtimeOf(engine)
  const incident = await runtime.getIncident(IncidentId(incidentId))
  if (incident === undefined) throw await notOpen(runtime, incidentId, engine.engineId)
  const [details, businessKey] = await Promise.all([
    incident.details ?? runtime.getIncidentDetails(incident.id),
    businessKeyOf(runtime, incident),
  ])
  const { message, stacktrace } = wordsOf(incident, details)
  const webApp = webAppUrlOf(engine.cockpitUrl)
  const { branding } = engine.provider
  const payload = buildIncidentIssuePayload({
    incident: {
      id: incident.id,
      type: incident.type,
      elementId: incident.elementId,
      message,
      definitionId: incident.definition.id,
      instanceId: incident.instanceId,
      tenantId: incident.definition.tenantId,
      createdAt: incident.createdAt,
      rootCauseIncidentId: incident.id,
    },
    definitionKey: incident.definition.bpmnProcessId,
    businessKey,
    stacktrace,
    webApp: webApp === null ? null : { name: branding.webApp ?? branding.displayName, url: webApp },
    engineName: branding.displayName,
    repository,
  })
  const unread = [
    ...(stacktrace === null ? ["stacktrace"] : []),
    ...(businessKey === null ? ["businessKey"] : []),
  ]
  return { ...payload, unread }
}
