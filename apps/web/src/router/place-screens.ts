/**
 * The page's own screens at the places of an engine's process and instance: the process screen at
 * a process's view or the list of its instances, the instance screen at an instance's view or its
 * history (`screenOf` of routes.ts, which names the place); the incident screen at the engine's
 * incidents, whose places share their shapes (#671 S7b).
 */

import { engineIncidentsScreenOf } from "./incidents-address.js"
import { isSegment } from "./paths.js"
import type { PageScreen } from "./page-screen.js"
import { EVERY_PROCESS, RUNNING_LIST } from "./screen-queries.js"

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/**
 * The places of a process's view (its focus, its tenant) and of the list of its instances (the
 * tenant a process narrowed it to), as their shapes spell them: the process screen's.
 */
export const PROCESS_PLACES: ReadonlySet<string> = new Set([
  "engine,processDefinitionKey,view",
  "engine,focus,processDefinitionKey,view",
  "engine,processDefinitionKey,tenantId,view",
  "engine,focus,processDefinitionKey,tenantId,view",
  "engine,onlyTenant,processDefinitionKey,view",
])

/**
 * The instance screen at an instance's view or its history (its tab) on `engine`, with the root
 * incident in focus that a board's drill onto an incident of a Camunda 8 engine names beside its
 * instance (`incidentId`), whose address is that incident's under the instance.
 */
export function instanceScreenOf(engine: string, place: Place): PageScreen | undefined {
  const { view, processInstanceId: instance, incidentId: incident } = place
  if (!isSegment(instance)) return undefined
  if (view === "history") return { kind: "instance", engine, instance, tab: "history" }
  if (view !== "instance-detail") return undefined
  if (incident === undefined) return { kind: "instance", engine, instance }
  return isSegment(incident) ? { kind: "instance", engine, instance, incident } : undefined
}

/**
 * The engine screen at an engine's overview on `engine`: every process, or those with incident
 * where the place puts them in focus (its address's `?scope=incident`); at the engine's incidents,
 * the place of the same shape, the incident screen narrowed to the engine (#671 S7b).
 */
export function engineScreenOf(engine: string, place: Place): PageScreen | undefined {
  const { view, focus } = place
  if (view !== "overview") return engineIncidentsScreenOf(place)
  if (focus === undefined) return { kind: "engine", engine, filter: EVERY_PROCESS }
  return focus === "incidents"
    ? { kind: "engine", engine, filter: { scope: "withIncident" } }
    : undefined
}

/**
 * The process screen at a process's view or the list of its instances on `engine`, where the
 * process's id can be a segment of its address: in the tenant the place names (a process's, or the
 * one its list is narrowed to, which a process whose key holds others opens; none for null, the
 * process without one), its running instances listed, with its incidents in focus those with
 * incident. At the engine's incidents narrowed to a process, a place of the same shape, the incident
 * screen narrowed to the engine and the process (#671 S7b).
 */
export function processScreenOf(engine: string, place: Place): PageScreen | undefined {
  const { view, focus, processDefinitionKey: process } = place
  const tenantId = place.tenantId ?? place.onlyTenant
  const instances = view === "process-instances" && focus === undefined
  if (view !== "process-detail" && !instances) return engineIncidentsScreenOf(place)
  if (!isSegment(process)) return undefined
  const inTenant = typeof tenantId === "string" && tenantId !== "" ? { tenantId } : {}
  if (focus === undefined) {
    return { kind: "process", engine, process, ...inTenant, filter: RUNNING_LIST }
  }
  return focus === "incidents"
    ? { kind: "process", engine, process, ...inTenant, filter: { scope: "withIncident" } }
    : undefined
}
