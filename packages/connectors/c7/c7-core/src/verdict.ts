/**
 * The family's one live verdict on an engine: the status triage (`engine_status`, `pulse status`),
 * the MCP cockpit's overview and the web app's verdict feed all decide `ok`, `warning` or
 * `critical` here, by the same thresholds, over the open ROOT incidents (owner decision of
 * 2026-11-20: a failure counts once, where it was raised, however many call activities above it
 * hold a copy), grouped by the same cause and in the same words. The verdict's incident half and
 * the cause are the contract's rules (`Verdicts` and `IncidentCauses` of
 * @miragon/pulse-engine-core, proven on both dialects by its `verdict:` and `incidents:` laws);
 * this file applies them to an engine incident's fields (`CauseFields`) and keeps what only
 * Camunda 7 holds: the copy of an incident at a call activity (`rootIncidentCounts`) and the
 * findings of jobs, workers, locks and batches the caller judges beside them.
 */

import {
  ElementId,
  type Incident,
  type IncidentCause,
  IncidentCauses,
  Verdicts,
  type VerdictThresholds,
} from "@miragon/pulse-engine-core"
import type { EngineStatus, Severity } from "./findings.js"
import { isRootIncident } from "./root-incident.js"

/**
 * When open root incidents make an engine critical; a small installation may turn critical at 10
 * where a large one tolerates hundreds (the MCP server reads them from `ENGINE_HEALTH_*`, the CLI
 * takes the defaults). A call activity's copy of a called instance's incident counts toward
 * neither: a chain of calls that one failure stops counts that failure once. The contract's
 * `VerdictThresholds`.
 */
export type { VerdictThresholds } from "@miragon/pulse-engine-core"

/** The contract's defaults: 50 open root incidents, 25 of one cause. */
export const DEFAULT_VERDICT_THRESHOLDS: VerdictThresholds = Verdicts.DEFAULT_THRESHOLDS

/** The fields of an engine incident its cause is read from. */
export interface CauseFields {
  readonly activityId?: unknown
  readonly incidentType?: unknown
  readonly incidentMessage?: unknown
}

/** One cause of incidents: activity, incident type and message signature, across definitions. */
export interface IncidentCauseKey {
  readonly activityId: string
  readonly incidentType: string
  readonly signature: string
  /** `<activityId>::<incidentType>::<signature>`: the cockpit's cluster id, a route id. */
  readonly key: string
}

/** The activity of an incident without one (a batch or standalone job). */
const UNKNOWN_ACTIVITY = "(unknown)"

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback
}

/**
 * The contract's cause fields of an engine incident: its activity as the element, its type in the
 * engine's word, its message; what it lacks named as the cockpit always named it.
 */
function contractFields(incident: CauseFields): Pick<Incident, "elementId" | "type" | "message"> {
  return {
    elementId: ElementId(text(incident.activityId, UNKNOWN_ACTIVITY)),
    type: text(incident.incidentType, "unknown"),
    message: text(incident.incidentMessage, ""),
  }
}

/** The contract's cause in the family's words; the key is the contract's, byte for byte. */
function familyCause(cause: IncidentCause): IncidentCauseKey {
  return {
    activityId: cause.elementId,
    incidentType: cause.type,
    signature: cause.signature,
    key: cause.key,
  }
}

/**
 * The cause of an incident, over every definition that shares the activity id: the cockpit
 * clusters by it and the verdict counts by it. Its key is a route id of the cockpit's cluster
 * links, so a change breaks the links stored in earlier results.
 */
export function causeKeyOf(incident: CauseFields): IncidentCauseKey {
  return familyCause(IncidentCauses.of(contractFields(incident)))
}

/**
 * The cause with the most incidents, and their count; the first one seen wins a tie. Undefined
 * without incidents. Over a capped scan the count is a lower bound.
 */
export function largestCause(
  incidents: readonly CauseFields[],
): { readonly cause: IncidentCauseKey; readonly count: number } | undefined {
  const largest = Verdicts.largestCause(incidents.map(contractFields))
  return largest === undefined
    ? undefined
    : { cause: familyCause(largest.cause), count: largest.count }
}

export interface VerdictInput {
  /**
   * Every open root incident in scope (`rootIncidentCounts`): the processes' from an exact read
   * (never a capped page), those outside any process from the incidents read.
   */
  readonly openRootIncidents: number
  /**
   * The root incidents of the largest cause (`largestCause` over root incidents alone); a lower
   * bound when they were read from a capped scan, so it never raises a false `critical`.
   */
  readonly largestCluster: number
  /** The severities of the caller's other findings (overdue jobs, workers, batches), if it has any. */
  readonly findings?: readonly { readonly severity: Severity }[]
}

/** What the verdict reads of an open incident: its cause, whether it is a root incident, its process. */
export interface VerdictIncident extends CauseFields {
  readonly id?: unknown
  readonly rootCauseIncidentId?: unknown
  readonly processDefinitionId?: unknown
}

/**
 * The open incidents a verdict reads, newest first, copies included: whole, or `truncated` where
 * the read stopped before the engine's last one (a capped scan, a cut list), so what it counts of
 * them is a lower bound.
 */
export interface VerdictIncidents {
  readonly items: readonly VerdictIncident[]
  readonly truncated: boolean
}

/**
 * The open root incidents outside any process among those read (a batch's or the history
 * cleanup's failed job): no statistics row counts them, so engine_status, the CLI's status, the
 * chat and the web app show them as a count of their own, never summed into the processes' (owner
 * decision of 2026-11-26; the editors' webview follows once engine-core has the read). `atLeast`
 * where the read was cut: then more may stand beyond it, and `count` is a lower bound.
 */
export interface OutsideAnyProcess {
  readonly count: number
  readonly atLeast: boolean
}

/** The verdict's incident inputs (`rootIncidentCounts`) and the largest cause they name. */
export interface RootIncidentCounts {
  readonly openRootIncidents: number
  /** The part of `openRootIncidents` outside any process, the one value the surfaces show. */
  readonly outsideAnyProcess: OutsideAnyProcess
  readonly largestCluster: number
  /** The cause of `largestCluster`; absent without a root incident among those read. */
  readonly largestCause?: IncidentCauseKey
}

/** An incident no process holds: a batch's or the history cleanup's failed job. */
function outsideAnyProcess({ processDefinitionId }: VerdictIncident): boolean {
  return typeof processDefinitionId !== "string" || processDefinitionId === ""
}

/**
 * The verdict's incident inputs over ROOT incidents, for every caller of `engineVerdict` alike.
 * `ofProcesses` are the open root incidents of the processes in scope, from an exact read (the
 * definition statistics with `rootIncidents=true`, summed over every version, which count no copy
 * a call activity holds); `incidents` the open incidents read newest first, copies included, whole
 * or cut. Of those read, the root incidents (`isRootIncident`) outside any process join the total,
 * since no statistics row counts them, and stand apart as `outsideAnyProcess`; the root incidents
 * alone form the largest cause, so a copy never raises it. Over a cut read both are lower bounds,
 * so neither raises a false `critical`, and `outsideAnyProcess` says so.
 */
export function rootIncidentCounts(
  ofProcesses: number,
  incidents: VerdictIncidents,
): RootIncidentCounts {
  const roots = incidents.items.filter(isRootIncident)
  const largest = largestCause(roots)
  const outside = roots.filter(outsideAnyProcess).length
  return {
    openRootIncidents: ofProcesses + outside,
    outsideAnyProcess: { count: outside, atLeast: incidents.truncated },
    largestCluster: largest?.count ?? 0,
    ...(largest === undefined ? {} : { largestCause: largest.cause }),
  }
}

/** Whether the open root incidents alone make the engine critical (`Verdicts.incidentsAtThreshold`). */
export function incidentsAtThreshold(
  input: Pick<VerdictInput, "openRootIncidents" | "largestCluster">,
  thresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): boolean {
  return Verdicts.incidentsAtThreshold(input, thresholds)
}

/**
 * `critical` from `criticalIncidents` open root incidents, from `criticalClusterSize` root
 * incidents of one cause or with a critical finding; `warning` with any open root incident or any
 * other finding; else `ok` (`Verdicts.of`).
 */
export function engineVerdict(
  input: VerdictInput,
  thresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): EngineStatus {
  return Verdicts.of(input, thresholds)
}

/** When root incidents make the engine critical, in words with the thresholds in force. */
export function criticalIncidentsRule(
  thresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): string {
  return `>=${thresholds.criticalIncidents} open root incidents or >=${thresholds.criticalClusterSize} of one cause`
}
