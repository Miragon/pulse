import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"
import { countOf, isOne } from "./plural.js"

export const de: MessageCatalog = {
  // Words several views say alike, one entry each.
  "common.loading": "Wird geladen…",
  "common.noData": "Keine Daten verfügbar",
  "common.actions": "Aktionen",
  "common.activity": "Aktivität",
  "common.running": "Laufend",
  "common.process": "Prozess",
  "common.instance": "Instanz",
  "common.crossEngine": "Engine-übergreifende Übersicht",
  "common.stateRunning": "Läuft",
  "common.stateSuspended": "Ausgesetzt",
  "common.stateCancelled": "Abgebrochen",
  "common.stateCompleted": "Abgeschlossen",
  "common.history": "Verlauf",
  "common.errorMessage": "Fehlermeldung",
  "common.runningInstances": "Laufende Instanzen",
  "common.retryScheduled": "Neu eingeplant",
  "common.incident": "Incident",
  "common.engine": "Engine",
  "common.jobsWithoutRetries": "Jobs ohne Versuche",
  "common.openIncidents": "Offene Incidents",
  "common.keepOpen": "Offen lassen",
  "common.type": "Typ",
  "common.businessKey": "Geschäftsschlüssel",
  "common.noProcessMatch": "Keine Prozesse passen zum Filter.",
  "common.noBpmnDiagram": "Kein BPMN-Diagramm verfügbar",
  "common.noIncidents": "Keine offenen Incidents.",
  "common.processFlow": "Prozessablauf",
  "common.viewProcess": "Prozess anzeigen",
  "common.activityTree": "Aktivitätsbaum",
  "common.variables": "Variablen",
  "common.stacktrace": "Stacktrace",
  "common.started": "Gestartet",
  "common.state": "Status",
  "common.retryJob": "Job neu versuchen",
  "common.error": "Fehler",
  "common.occurred": "Aufgetreten",
  "common.startedAt": "Gestartet {time}",
  "common.all": "Alle",
  "common.environment": "Umgebung",
  "common.processInstance": "Prozessinstanz",
  "common.instances": "Instanzen",
  "common.refresh": "Aktualisieren",
  "common.refreshing": "Wird aktualisiert…",
  "common.retry": "Neu versuchen",
  "common.resolve": "Als gelöst markieren",
  "common.resolved": "Als gelöst markiert",
  "common.incidentNoun": ({ count }) => (isOne(count) ? "Incident" : "Incidents"),
  "common.activityCount": ({ count }) => countOf(count, "Aktivität", "Aktivitäten"),
  "common.openIncidentCount": ({ count }) => countOf(count, "offener Incident", "offene Incidents"),
  "cockpit.section.overview": "Übersicht",
  "cockpit.section.incidents": "Incidents",
  "cockpit.section.jobs": "Jobs",
  // Die {id} kommt bereits gekürzt an (Kit-`truncate` ergänzt die Ellipse).
  "cockpit.crumb.instance": ({ id }) => `Instanz ${String(id)}`,
  "cockpit.crumb.incident": ({ id }) => `Incident ${String(id)}`,
  "cockpit.crumb.cluster": ({ activity }) => String(activity),
  "cockpit.crumb.processInTenant": ({ process, tenant }) =>
    `${String(process)} · Mandant ${String(tenant)}`,
  "cockpit.crumb.incidentAt": ({ activity }) => `Incident bei ${String(activity)}`,
  "cockpit.loading.engines": "Engines werden geladen…",
  "cockpit.empty.enginesTitle": "Keine Engines konfiguriert",
  "cockpit.empty.engines":
    "Bitte deine Administration, eine Engine in der Server-Konfiguration einzutragen. Dann erscheint sie hier.",
  "cockpit.signature": "Pulse",
  "cockpit.aria.breadcrumb": "Navigationspfad",
  "cockpit.aria.sections": "Cockpit-Bereiche",
  "cockpit.aria.activeEngine": "Gewählte Engine",
  "cockpit.aria.engineSwitchHint": "Wähl eine Engine und drück Enter, um zu ihr zu wechseln.",
  "cockpit.landing.title": "Operations Cockpit",
  "cockpit.landing.subtitle": ({ count }) =>
    `${countOf(count, "Engine", "Engines")} konfiguriert. Wähl eine, um mit ihr zu arbeiten.`,
  "cockpit.landing.subtitle.env": ({ count, envCount }) =>
    `${countOf(count, "Engine", "Engines")} in ${countOf(envCount, "Umgebung", "Umgebungen")}. Wähl eine, um mit ihr zu arbeiten.`,
  "cockpit.landing.subtitle.boards": ({ count, boardCount }) =>
    `${countOf(count, "Engine", "Engines")} und ${countOf(boardCount, "Board", "Boards")}. Wähl aus, womit du arbeiten willst.`,
  "cockpit.landing.envLabel": ({ env }) => `Umgebung ${String(env).toUpperCase()}`,
  "cockpit.landing.default": "Standard",
  "cockpit.landing.status.loading": "lädt …",
  "cockpit.landing.status.notLoaded": "nicht geladen",
  "cockpit.landing.status.refused": "Profil abgelehnt",
  "cockpit.landing.status.unreachable": "nicht erreichbar",
  "cockpit.landing.status.unauthorized": "Zugangsdaten abgelehnt",
  "cockpit.landing.status.forbidden": "Zugriff verweigert",
  "cockpit.landing.status.empty": "leer",
  "cockpit.landing.status.unjudged": "kein Prozess zu beurteilen",
  "cockpit.landing.status.incidents": ({ count }) => countOf(count, "Incident", "Incidents"),
  "cockpit.landing.status.outside": ({ count }) =>
    `${countOf(count, "Incident", "Incidents")} außerhalb von Prozessen`,
  "cockpit.landing.status.failedJobs": ({ count }) =>
    countOf(count, "Job ohne Versuche", "Jobs ohne Versuche"),
  "cockpit.landing.status.idle": "keine laufenden Instanzen",
  "cockpit.landing.status.healthy": "keine Incidents",
  "cockpit.landing.engines": "Engines",
  "cockpit.landing.boards": "Boards",
  // Eine Board-Datei, die kein Board ergibt: abgelehnt, wie ein Profil, das der Server nicht nutzt.
  "cockpit.landing.boardRefused": ({ count }) =>
    `Datei abgelehnt: ${countOf(count, "Problem", "Probleme")}`,
  "cockpit.landing.boardRefusedHint":
    "Zu einer abgelehnten Datei zeigt Pulse kein Board. Die Probleme der Datei stehen im Log, das der Server beim Start schreibt. Wer den Server betreibt, kann die Datei korrigieren.",
  "cockpit.crumb.allEngines": "Alle Engines",
  "cockpit.engineGone": ({ engineId }) =>
    `Die Engine ${String(engineId)} ist auf diesem Server nicht mehr konfiguriert.`,
  // Nach einem Engine-Wechsel: der Prozess der Ansicht ist auf der neuen Engine nicht da.
  "cockpit.processGone": ({ process, engineId }) =>
    `${String(process)} ist auf ${String(engineId)} nicht bereitgestellt.`,
  // Eine Engine eines anderen Dialekts: ihre Zeile auf der Landing, wo ihre Übersicht sie nicht
  // liest, der eine Zustand einer Route, die sie nicht liest (BoardsOnlyEngineGate, `sections` die
  // Abschnitte des Kopfs, die sie lesen, in ihren Wörtern), und die Zeile der Übersicht.
  "cockpit.landing.status.onBoards": ({ product }) => `${String(product)}, auf Boards`,
  "cockpit.landing.status.onNoBoard": ({ product }) => `${String(product)}, noch auf keinem Board`,
  "cockpit.boardsOnly.title": ({ engine, product }) =>
    `${String(engine)} läuft auf ${String(product)}`,
  "cockpit.boardsOnly.onBoards": ({ sections }) =>
    `Diese Ansicht liest nur Camunda-7-Engines. Öffne stattdessen ${String(sections)}, oder ein Board, das sie nennt.`,
  "cockpit.boardsOnly.noBoard": ({ sections }) =>
    `Diese Ansicht liest nur Camunda-7-Engines. Öffne stattdessen ${String(sections)}.`,
  "cockpit.boardsOnly.boards": ({ engine }) => `Boards, die ${String(engine)} nennen`,
  "cockpit.boardsOnly.webApp": ({ webApp }) => `Du kannst sie auch in ${String(webApp)} öffnen.`,
  // Die IDs der Engines folgen, jede ganz in ihrer Zeile.
  "fleet.boardsOnly": ({ product }) =>
    `${String(product)}, in der eigenen Übersicht, nicht in dieser:`,
  // Die Instanzliste eines Camunda-8-Clusters (#767 C3): Die Suche findet einen ganzen
  // Geschäftsschlüssel, angehaltene Instanzen liest Pulse nicht, und ein Cluster, der dem Server
  // keinen Prozess nennt, zeigt keine.
  "processInstances.searchLabelCluster": "Instanzen nach ganzem Geschäftsschlüssel suchen",
  "processInstances.searchPlaceholderCluster": "Nach ganzem Geschäftsschlüssel suchen…",
  "processInstances.noMatchSearchCluster":
    "Die Suche findet einen ganzen Geschäftsschlüssel, nie einen Teil davon. Achte auf Groß- und Kleinschreibung.",
  "processInstances.suspendedUnread":
    "Ausgesetzte Instanzen eines Camunda-8-Clusters liest Pulse nicht.",
  // Eine Liste nach exaktem Geschäftsschlüssel oder Variablenbedingungen (#980) liest wie die eines
  // Clusters: ohne Aussetzung, und Bedingungen, die eine Engine ablehnt, sagen es an Stelle der Liste.
  "processInstances.suspendedUnreadConditions":
    "Eine Liste nach Bedingungen liest keine Aussetzung. Entferne sie, um ausgesetzte Instanzen zu sehen.",
  "processInstances.operatorLike": "passt zu",
  "processInstances.refused": "Nach diesen Bedingungen kann die Engine nicht suchen",
  "processInstances.refusedHint": "Es wurde nichts gelesen. Entferne die Bedingungen.",
  "processInstances.clearConditions": "Bedingungen entfernen",
  // Die Eingabe einer Bedingung (#980): ein Schlüssel, vorgegeben der Geschäftsschlüssel oder der
  // Name einer Variablen, dann die Suche oder ein Operator und ein Wert.
  "processInstances.conditionKey": "Suchen oder filtern nach",
  "processInstances.operator": "Operator",
  "processInstances.valuePlaceholder": '42, true oder "Text"',
  "processInstances.valueMissing": 'Gib einen Wert ein, oder "" für leeren Text.',
  "processInstances.addCondition": "Bedingung hinzufügen",
  "processInstances.clearKey": "Schlüssel zurücksetzen",
  "processInstances.conditionsMost": ({ count }) =>
    `Diese Liste nimmt höchstens ${countOf(count, "Bedingung", "Bedingungen")}. Entferne eine, um eine andere hinzuzufügen.`,
  "processInstances.namesNoProcess": "Nach Variablen filterst du in der Liste eines Prozesses.",
  "processInstances.namesNone": "Die neuesten Instanzen haben keine Variablen.",
  "processInstances.namesError": "Die Variablennamen konnten nicht geladen werden",
  // Eine Liste nach Bedingungen sucht ganze Schlüssel und von mehreren Mandanten einen, die Liste ohne
  // sie auch Teile davon und alle Mandanten (#980).
  "processInstances.wholeKeyOnly":
    "Mit Bedingungen findet die Suche einen ganzen Geschäftsschlüssel, nie einen Teil davon.",
  "processInstances.oneTenant":
    "Bedingungen durchsuchen nur diese Instanzen: {tenant}. Für einen anderen Mandanten öffne dessen Prozess aus der Übersicht.",
  "processInstances.unlisted":
    "Keine Instanzen zu zeigen: kein Prozess bereitgestellt, oder Pulse darf sie nicht lesen.",
  // Die Typen von Incidents, die Camunda 7 selbst auslöst (incidentTypeWords).
  "incident.type.failedJob": "Fehlgeschlagener Job",
  "incident.type.failedExternalTask": "Fehlgeschlagener External Task",
}
