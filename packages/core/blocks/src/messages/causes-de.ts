import type { CausesWordKey } from "./causes-en.js"
import { INCIDENT_TYPES } from "./instance-de.js"
import { countOf, humanized, isOne, type Message } from "./message.js"

/** Where the counts were read: one engine in view says none, else how many of how many. */
function onEngines(read: unknown, engines: unknown): string {
  if (engines === undefined) return ""
  return read === engines
    ? ` auf ${countOf(engines, "Engine", "Engines")}`
    : ` auf ${String(read)} von ${countOf(engines, "Engine", "Engines")}`
}

/**
 * The German words of the open root incidents by process and cause and of a cause's incidents, one
 * entry for every English key (brand-tone: du).
 */
export const causesDe: Readonly<Record<CausesWordKey, Message>> = {
  "list.label": "Incidents nach Ursache",
  "list.summary": ({ incidents, processes, read, engines, lastHour }) =>
    `${countOf(incidents, "offener Incident", "offene Incidents")} in ${countOf(processes, "Prozess", "Prozessen")}${onEngines(read, engines)}, alle Versionen; ${String(lastHour)} in der letzten Stunde.`,
  "list.stopped":
    "Gruppiert aus den neuesten Incidents jeder Engine, mit ≥, wo Pulse nicht alle gelesen hat.",
  "list.reading": "Pulse liest noch {engines}.",
  "list.noProcessListed":
    "Pulse sieht auf {engine} keinen Prozess, darum sind die Incidents der Engine unbekannt.",
  "list.none": ({ engines }) =>
    isOne(engines)
      ? "Keine offenen Incidents auf der 1 Engine."
      : `Keine offenen Incidents auf den ${String(engines)} Engines.`,
  "list.noneRead": ({ engines }) =>
    isOne(engines)
      ? "Keine offenen Incidents auf der 1 gelesenen Engine."
      : `Keine offenen Incidents auf den ${String(engines)} gelesenen Engines.`,
  "list.noneOn": "Keine offenen Incidents auf {engine}.",
  "list.noMatch": "Keine offenen Incidents passen zu diesen Filtern.",
  "list.clear": "Filter entfernen",
  "column.element": "Element",
  "column.type": "Typ",
  "column.cause": "Ursache",
  "column.engines": "Engines",
  "column.lastHour": "Letzte Stunde",
  "column.newest": "Neuester",
  "column.incidents": "Incidents",
  "head.incidents": ({ count }) => (isOne(count) ? "offener Incident" : "offene Incidents"),
  "head.lastHour": "{count} in der letzten Stunde",
  "head.tenant": "Mandant {tenant}",
  "foot.more": ({ count }) => `${countOf(count, "weitere Ursache", "weitere Ursachen")}.`,
  "foot.newestOfProcess": "Nur die neuesten {count} dieses Prozesses sind hier gruppiert.",
  "foot.olderThanRead": "Seine Incidents sind älter als die hier gruppierten.",
  "foot.newest": "Nur die neuesten {count} sind hier gruppiert.",
  "foot.showProcess": "Zeig nur diesen Prozess",
  "foot.showOlder": "Zeig ältere Incidents",
  "cause.type": ({ type }) => INCIDENT_TYPES[String(type)] ?? humanized(String(type)),
  "cause.engines": "{first} +{more}",
  "cause.row": ({ type, element, process, message, count, lastHour }) =>
    `${String(type)} an ${String(element)} in ${String(process)}: ${String(message)}. ${countOf(count, "Incident", "Incidents")}, ${String(lastHour)} in der letzten Stunde`,
  "cause.message": "Incident-Meldung",
  "cause.messageStart": "Anfang der Incident-Meldung",
  "cause.copyHint": ({ length }) =>
    `Enter öffnet die Ursache, Strg oder Cmd+C kopiert die Meldung ihres neuesten Incidents, bis zu ${isOne(length) ? "ihrem ersten Zeichen" : `ihren ersten ${String(length)} Zeichen`}.`,
  alarm: "Hat offene Incidents",
  "id.element": "Element-ID",
  "id.process": "BPMN-Prozess-ID",
  "id.instance": "Instanz-ID",
  "id.incident": "Incident-ID",
  "incidents.label": "Incidents mit dieser Ursache",
  "incidents.head": "{type} an {element}, in {processes}",
  "incidents.process": "{name} ({key})",
  "incidents.processInTenant": "{process}, Mandant {tenant}",
  "incidents.rootCause": "Grundursache: {cause}",
  "incidents.atElement": "an diesem Element mit diesem Typ, alle Versionen",
  "incidents.withMessage": "mit dieser Meldung",
  "incidents.lastHour": "in der letzten Stunde",
  "incidents.uncounted": "Unbekannt: Die Engine hat sie nicht gezählt",
  "incidents.onEngines": ({ read, engines }) =>
    `Gezählt auf ${String(read)} von ${countOf(engines, "Engine", "Engines")}.`,
  "incidents.column.engine": "Engine",
  "incidents.column.process": "Prozess",
  "incidents.column.instance": "Instanz",
  "incidents.column.version": "Version",
  "incidents.column.raised": "Aufgetreten",
  "incidents.column.message": "Meldung",
  "incidents.version": "v{version}",
  "incidents.versionUnknown": "unbekannt",
  "incidents.versionGone": "Die Engine hat diese Version nicht mehr",
  "incidents.row": "Incident in Instanz {instance}, aufgetreten {time}",
  "incidents.rowOn": "Incident in Instanz {instance} auf {engine}, aufgetreten {time}",
  "incidents.shown": "{shown} von {total}",
  "incidents.none": "Keine offenen Incidents mit dieser Ursache.",
}
