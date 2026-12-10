import { countOf, humanized, isOne, type Message } from "./message.js"

/** Where the counts were read: one engine in view says none, else how many of how many. */
function onEngines(read: unknown, engines: unknown): string {
  if (engines === undefined) return ""
  const all = countOf(engines, "engine", "engines")
  return read === engines ? ` on ${all}` : ` on ${String(read)} of ${all}`
}

/**
 * The English words of the open root incidents by process and cause (`IncidentsByCause`) and of a
 * cause's incidents (`CauseIncidents`), a catalog of their own, so a surface that shows no incident
 * screen (the editors) bundles none of them. Every key has its German entry in `causes-de.ts`.
 */
export const causesEn = {
  "list.label": "Incidents by cause",
  "list.summary": ({ incidents, processes, read, engines, lastHour }) =>
    `${countOf(incidents, "open incident", "open incidents")} in ${countOf(processes, "process", "processes")}${onEngines(read, engines)}, all versions; ${String(lastHour)} in the last hour.`,
  "list.stopped": "Grouped from each engine's newest incidents, ≥ where a read stopped.",
  "list.reading": "Still reading {engines}.",
  "list.noProcessListed":
    "Pulse sees no process on {engine}, so the engine's incidents are unknown.",
  "list.none": ({ engines }) =>
    `No open incidents on the ${countOf(engines, "engine", "engines")}.`,
  "list.noneRead": ({ engines }) =>
    `No open incidents on the ${countOf(engines, "engine", "engines")} read.`,
  "list.noneOn": "No open incidents on {engine}.",
  "list.noMatch": "No open incidents match these filters.",
  "list.clear": "Clear filters",
  "column.element": "Element",
  "column.type": "Type",
  "column.cause": "Cause",
  "column.engines": "Engines",
  "column.lastHour": "Last hour",
  "column.newest": "Newest",
  "column.incidents": "Incidents",
  "head.incidents": ({ count }) => (isOne(count) ? "open incident" : "open incidents"),
  "head.lastHour": "{count} in the last hour",
  "head.tenant": "tenant {tenant}",
  "foot.more": ({ count }) => `${countOf(count, "more cause", "more causes")}.`,
  "foot.newestOfProcess": "Only the newest {count} of this process are grouped here.",
  "foot.olderThanRead": "Its incidents are older than those grouped here.",
  "foot.newest": "Only the newest {count} are grouped here.",
  "foot.showProcess": "Show this process alone",
  "foot.showOlder": "Show older incidents",
  "cause.type": ({ type }) => humanized(String(type)),
  "cause.engines": "{first} +{more}",
  "cause.row": ({ type, element, process, message, count, lastHour }) =>
    `${String(type)} at ${String(element)} in ${String(process)}: ${String(message)}. ${countOf(count, "incident", "incidents")}, ${String(lastHour)} in the last hour`,
  "cause.message": "incident message",
  "cause.messageStart": "start of the incident message",
  "cause.copyHint": ({ length }) =>
    `Enter opens the cause, Ctrl or Cmd+C copies its newest incident message, up to its first ${isOne(length) ? "character" : `${String(length)} characters`}.`,
  alarm: "Has open incidents",
  "id.element": "element ID",
  "id.process": "BPMN process ID",
  "id.instance": "instance ID",
  "id.incident": "incident ID",
  "incidents.label": "Incidents with this cause",
  "incidents.head": "{type} at {element}, in {processes}",
  "incidents.process": "{name} ({key})",
  "incidents.processInTenant": "{process}, tenant {tenant}",
  "incidents.rootCause": "Root cause: {cause}",
  "incidents.atElement": "at this element of this type, all versions",
  "incidents.withMessage": "with this message",
  "incidents.lastHour": "in the last hour",
  "incidents.uncounted": "Unknown: the engine did not count them",
  "incidents.onEngines": ({ read, engines }) =>
    `Counted on ${String(read)} of ${countOf(engines, "engine", "engines")}.`,
  "incidents.column.engine": "Engine",
  "incidents.column.process": "Process",
  "incidents.column.instance": "Instance",
  "incidents.column.version": "Version",
  "incidents.column.raised": "Raised",
  "incidents.column.message": "Message",
  "incidents.version": "v{version}",
  "incidents.versionUnknown": "unknown",
  "incidents.versionGone": "The engine no longer holds this version",
  "incidents.row": "Incident in instance {instance}, raised {time}",
  "incidents.rowOn": "Incident in instance {instance} on {engine}, raised {time}",
  "incidents.shown": "{shown} of {total}",
  "incidents.none": "No open incidents with this cause.",
} satisfies Readonly<Record<string, Message>>

/** A key of the words of the open root incidents by process and cause. */
export type CausesWordKey = keyof typeof causesEn
