import type { Message } from "@miragon/pulse-widget-shell/widgets"
import type { en } from "./en.js"

/**
 * Die eigenen Worte der Web-App auf Deutsch: Rahmen und Navigation, Hinweise, das Drumherum ihrer
 * Screens (Leisten und Zustände; ihre Tabellen formulieren die Blöcke) und die Seite nach der
 * Abmeldung.
 */
export const de = {
  "frame.product": "Pulse",
  "frame.signedInAs": "Angemeldet als {name}",
  "frame.signOut": "Abmelden",
  "frame.signingOut": "Wird abgemeldet…",
  "frame.skipToContent": "Zum Inhalt springen",
  "title.page": "{page} · Pulse",

  "nav.label": "Pulse",
  "nav.start": "Start",
  "nav.engines": "Engines",
  "nav.boards": "Boards",
  "nav.section.processes": "Prozesse",
  "nav.section.incidents": "Incidents",
  "nav.section.jobs": "Jobs",
  "nav.boardsOnly": "nur Boards",
  "nav.refused": "abgelehnt",
  "nav.enginesFailed": "Die Engines konnten nicht geladen werden. Lade die Seite neu.",
  "nav.menu": "Menü",
  "nav.search.label": "Instanz suchen",
  "nav.search.placeholder": "Instanz suchen",
  "nav.search.hint": "ID oder Geschäftsschlüssel, genau",
  "nav.search.tooLong":
    "Eine ID oder ein Geschäftsschlüssel hat höchstens {most} Zeichen. Kürze den Text, um zu suchen.",
  "nav.close": "Menü schließen",
  "title.board": "Board {board} · Pulse",

  "notice.ended.title": "Deine Sitzung ist abgelaufen",
  "notice.ended.detail": "Melde dich erneut an, um dort weiterzumachen, wo du warst.",
  "notice.changed.title": "Du hast dich in einem anderen Tab neu angemeldet",
  "notice.changed.detail":
    "Diese Seite zeigt noch deine frühere Sitzung. Lade sie neu, um weiterzumachen.",
  "notice.signOutFailed.title": "Abmelden hat nicht geklappt",
  "notice.signOutFailed.detail": "Pulse hat deine Sitzung behalten. Versuche es erneut.",
  "notice.signInAgain": "Erneut anmelden",
  "notice.reload": "Seite neu laden",

  "page.ended.title": "Deine Sitzung ist abgelaufen",
  "page.ended.description": "Melde dich erneut an, um diese Seite zu öffnen.",
  "page.unreachable.title": "Pulse antwortet nicht",
  "page.unreachable.description":
    "Deine Sitzung konnte nicht gelesen werden. Versuche es gleich noch einmal.",

  "screen.refresh": "Aktualisieren",
  "screen.refreshing": "Wird aktualisiert…",
  "screen.copyLink": "Link kopieren",
  "screen.copyLinkTitle": "Link zu dieser Ansicht kopieren, so wie sie gerade ist",
  "screen.link": "Link",
  "screen.refreshFailed": "Die Ansicht konnte nicht aktualisiert werden",
  "screen.refreshStale": "Du siehst den zuletzt geladenen Stand.",
  "screen.productUnknown": "Die Engine hat nicht gesagt, was sie ist",
  "screen.engine.loading": "Die Prozesse von {engine} werden geladen…",
  "screen.engine.failed": "Die Prozesse von {engine} konnten nicht geladen werden",
  "screen.cluster.floor.title": "Pulse liest Camunda {floor} oder neuer",
  "screen.cluster.floor.detail":
    "Der Cluster von {engine} läuft auf Camunda {runs}. Bitte die Person, die ihn betreibt, ihn auf {floor} oder neuer zu aktualisieren.",
  "screen.cluster.storage.title": "Der Cluster von {engine} hat keinen Sekundärspeicher",
  "screen.cluster.storage.detail":
    "Pulse liest die Such-API des Clusters, und die braucht einen Sekundärspeicher wie Elasticsearch, OpenSearch oder eine relationale Datenbank. Bitte die Person, die den Cluster betreibt, einen einzurichten.",

  "screen.instance.loading": "Die Instanz {instance} wird geladen…",
  "screen.instance.failed": "Die Instanz {instance} konnte nicht geladen werden",
  "screen.instance.unknown.title": "Die Instanz {instance} gibt es auf der Engine {engine} nicht",
  "screen.instance.unknown.description":
    "Die Engine kennt keine solche Instanz, weder laufend noch beendet. Prüfe die Adresse oder such die Instanz bei den Prozessen der Engine.",
  "screen.instance.unknown.processes": "Prozesse von {engine}",
  "screen.instance.id": "Instanz-ID",
  "screen.instance.details": "Details der Instanz",
  "screen.instance.split": "Diagramm und Details anders aufteilen",
  "screen.instance.truncated": "Manche Listen sind gekürzt, Pulse zeigt nur einen Teil davon.",
  "screen.instance.noIncidents": "Diese Instanz hat keine offenen Incidents.",

  "screen.process.loading": "Der Prozess {process} wird geladen…",
  "screen.process.inTenant": "{engine} · Mandant {tenant}",
  "screen.process.failed": "Der Prozess {process} konnte nicht geladen werden",
  "screen.process.unknown.title": "Den Prozess {process} gibt es auf der Engine {engine} nicht",
  "screen.process.unknown.inTenant":
    "Den Prozess {process} gibt es im Mandanten {tenant} auf der Engine {engine} nicht",
  "screen.process.unknown.description":
    "Die Engine hat keine Version dieses Prozesses. Prüfe die Adresse oder such den Prozess bei den Prozessen der Engine.",
  "screen.process.unknown.processes": "Prozesse von {engine}",
  "screen.process.versionMissing":
    "Die Version {version} dieses Prozesses gibt es auf der Engine nicht",
  "screen.process.versionShown": "Pulse zeigt v{shown}, die neueste Version.",
  "screen.process.statisticsUnread":
    "Die Zahlen im Diagramm konnten nicht geladen werden. Aktualisiere, um es erneut zu versuchen.",
  "screen.process.callsUnread":
    "Die Prozesse, die diese Version aufruft, konnten nicht geladen werden. Aktualisiere, um es erneut zu versuchen.",
  "screen.process.split": "Diagramm und Instanzen anders aufteilen",
  "screen.process.incidents": "Incidents dieses Prozesses",
  "screen.process.instances": "Liste der Instanzen",
  "screen.process.list.loading": "Die Instanzen werden geladen…",
  "screen.process.list.failed": "Die Instanzen konnten nicht geladen werden",
  "screen.process.list.refused": "Mit diesen Variablenbedingungen kann die Engine nicht suchen",
  "screen.process.list.tooMany":
    "Diese Engine nimmt höchstens {max} Variablenbedingungen. Entferne oben Bedingungen, um die Instanzen zu sehen.",
  "screen.process.list.clear": "Variablenbedingungen entfernen",
  "screen.process.more.failed": "Weitere Instanzen konnten nicht geladen werden",

  "screen.start.title": "Alle Engines",
  "screen.start.engines": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 Engine" : `${String(count)} Engines`,
  "screen.start.refused": "{count} abgelehnt",
  "screen.start.incidents": "Incidents",
  "screen.start.loading": "Die Engines werden geladen…",
  "screen.start.listFailed": "Die Engines konnten nicht geladen werden",
  "screen.start.failed": "{engine} konnte nicht gelesen werden",
  "screen.start.engines.title": "Engines",
  "screen.start.runsWhere": "Was wo läuft",
  "screen.start.runsWhereHint": "laufende Instanzen je Engine · alle Versionen",
  "screen.start.runsWhereLoading": "Die Prozesse jeder Engine werden gelesen…",
  "screen.start.boards": "Boards",
  "screen.start.boards.column.board": "Board",
  "screen.start.boards.column.engines": "Engines",
  "screen.start.boards.row": "Board {title}",
  "screen.start.boards.id": "Board-ID",
  "screen.start.boards.refused": ({ count }: Readonly<Record<string, unknown>>) =>
    `Datei abgelehnt: ${String(count)} ${String(count) === "1" ? "Problem" : "Probleme"}`,
  "screen.start.boards.refusedHint":
    "Zu einer abgelehnten Datei zeigt Pulse kein Board. Die Probleme der Datei stehen im Log, das der Server beim Start schreibt. Wer den Server betreibt, kann die Datei korrigieren.",

  "screen.search.title": "Instanz suchen",
  "screen.search.empty":
    "Gib die ID einer Instanz oder ihren genauen Geschäftsschlüssel in das Suchfeld der Navigation ein.",
  "screen.search.loading": "Alle Engines werden nach {text} durchsucht…",
  "screen.search.listFailed": "Die Engines für die Suche konnten nicht geladen werden",
  "screen.search.found": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 Instanz gefunden" : `${String(count)} Instanzen gefunden`,
  "screen.search.searched": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 Engine durchsucht" : `${String(count)} Engines durchsucht`,
  "screen.search.exact": "genaue Suche",
  "screen.search.failed": "{engine} konnte nicht durchsucht werden",
  "screen.search.tooLong":
    "Die ID oder der Geschäftsschlüssel einer Instanz hat höchstens {most} Zeichen. Kürze den Text im Suchfeld und suche noch einmal.",
  "screen.search.unsearched": "Keine Engine konnte durchsucht werden",
  "screen.search.unsearchedHint":
    "Oben steht für jede Engine, warum sie nicht durchsucht werden konnte und was du tun kannst.",

  "screen.incidents.title": "Incidents",
  "screen.incidents.titleOn": "{engine} · Incidents",
  "screen.incidents.loading": "Die offenen Incidents aller Engines werden gelesen…",
  "screen.incidents.loadingOn": "Die offenen Incidents von {engine} werden gelesen…",
  "screen.incidents.listFailed": "Die Engines konnten nicht geladen werden",
  "screen.incidents.failed": "{engine} konnte nicht gelesen werden",
  "screen.incidents.unread": "Keine Engine konnte gelesen werden",
  "screen.incidents.unreadHint":
    "Oben steht für jede Engine, warum sie nicht gelesen werden konnte und was du tun kannst.",
  "screen.incidents.filters": "Incidents filtern",
  "screen.incidents.engine": "Engine",
  "screen.incidents.allEngines": "Alle Engines",
  "screen.incidents.allProcesses": "Alle Prozesse",
  "screen.incidents.processOption": "{name} ({key})",
  "screen.incidents.processInTenant": "{process}, Tenant {tenant}",
  "screen.incidents.process": "Prozess",
  "screen.incidents.allTypes": "Alle Typen",
  "screen.incidents.type": "Incident-Typ",
  "screen.incidents.search": "Ursachen durchsuchen",
  "screen.incidents.searchPlaceholder": "Element, Meldung, Prozess suchen",
  "screen.incidents.searchRows": "Instanz- oder Incident-ID suchen",
  "screen.incidents.tooLong":
    "Eine Suche hat höchstens {most} Zeichen. Kürze den Text, um zu suchen.",
  "screen.incidents.element": "An",
  "screen.incidents.signature": "Meldung",
  "screen.incidents.before": "Aufgetreten vor",
  "screen.incidents.clear": "Filter entfernen",
  "screen.incidents.legend.label": "Was die Zahlen bedeuten",
  "screen.incidents.legend.scope": "Jede Zahl umfasst alle Versionen.",
  "screen.incidents.legend.incidents":
    "Incidents: die offenen Incidents, jeder einmal gezählt, bei dem Prozess, in dem er auftrat, nie bei einem Aufrufer, der auf ihn wartet.",
  "screen.incidents.legend.atLeast":
    "≥ markiert eine Untergrenze: Dort hat die Engine aufgehört zu lesen, es können mehr sein.",
  "screen.incidents.legend.order":
    "Was jetzt fehlschlägt, steht oben: nach Incidents in der letzten Stunde, dann nach Anzahl.",
  "screen.incidents.elsewhere": "Wo diese Meldung noch auftritt",
  "screen.incidents.viewProcess": "Prozess anzeigen",
  "screen.incidents.more.failed": "Weitere Incidents konnten nicht geladen werden",

  "tab.history": "Verlauf",
  "tab.incidents": "Incidents",
  "tab.waiting": "Wartet",
  "tab.variables": "Variablen",

  "diagram.label": "Diagramm von {process}",
  "diagram.loading": "Das Diagramm wird geladen…",
  "diagram.none": "Die Engine hat kein Diagramm für diese Version.",
  "diagram.readFailed":
    "Das Diagramm konnte nicht geladen werden. Aktualisiere, um es erneut zu versuchen.",
  "diagram.drawFailed": "Das Diagramm konnte nicht gezeichnet werden.",
  "diagram.callInstance": "Die Instanz {id} öffnen, die {element} aufgerufen hat",
  "diagram.callVersion": "{process} v{version} öffnen, aufgerufen an {element}",

  "caller.calledBy": "Aufgerufen von {caller}",
  "caller.processUnread": "Der Prozess des Aufrufers konnte nicht gelesen werden",
  "caller.open": "Aufrufer öffnen",

  "incident.title": "Incident {incident}",
  "incident.open": "Incident öffnen",
  "incident.sameCause": "Alle mit dieser Ursache",
  "incident.missing.title": "Der Incident {incident} ist in dieser Instanz nicht offen",
  "incident.missing.detail":
    "Vielleicht ist er schon gelöst. Die Instanz zeigt die Incidents, die sie jetzt hat.",
  "incident.missing.show": "Instanz zeigen",
  "incident.resolving": "Die Instanz des Incidents {incident} wird gesucht…",
  "incident.resolveFailed": "Die Instanz des Incidents {incident} konnte nicht geladen werden",
  "incident.textGone":
    "Die Engine hat zu diesem Incident keinen Text. Vielleicht ist er schon gelöst. Aktualisiere die Instanz.",

  "copy.done": "{label} kopiert",
  "copy.failed": "{label} nicht kopiert",
  "copy.failedHint": "Dein Browser hat es nicht erlaubt. Markiere den Text und kopiere ihn selbst.",

  "start.unknownEngine.title": "Die Engine {engine} gibt es auf diesem Server nicht",
  "start.unknownEngine.description":
    "Geh zur Startseite von Pulse. Sie zeigt die Engines und Boards dieses Servers.",

  "signedOut.denied.title": "Anmeldung abgelehnt",
  "signedOut.denied.description":
    "Dein Identitätsanbieter hat die Anmeldung bei Pulse abgelehnt. Frag deine Administration nach Zugang oder melde dich mit einem anderen Konto an.",
  "signedOut.expired.title": "Anmeldung abgelaufen",
  "signedOut.expired.description":
    "Die Anmeldung ist abgelaufen, bevor sie abgeschlossen war. Melde dich erneut an.",
  "signedOut.failed.title": "Anmeldung fehlgeschlagen",
  "signedOut.failed.description":
    "Pulse konnte deine Anmeldung nicht abschließen. Melde dich erneut an.",
  "signedOut.audience.title": "Anmeldung gilt nicht für diesen Server",
  "signedOut.audience.description":
    "Dein Identitätsanbieter hat ein Token ausgestellt, das nicht für diesen Pulse-Server bestimmt ist. Bitte deine Administration, den Server als Zielgruppe des Anmelde-Clients einzutragen.",
  "signedOut.signed_out.title": "Du hast dich abgemeldet",
  "signedOut.signed_out.description": "Melde dich wieder an, um Pulse zu öffnen.",
  "signedOut.signed_out_local.title": "Du hast dich von Pulse abgemeldet",
  "signedOut.signed_out_local.description":
    "Deine Anmeldung bei {provider} läuft womöglich weiter. Melde dich auch dort ab, wenn andere diesen Browser nutzen.",
  "signedOut.yourProvider": "deinem Identitätsanbieter",
  "signedOut.unavailable.title": "Der Anmeldedienst antwortet nicht",
  "signedOut.unavailable.description":
    "Pulse erreicht deinen Identitätsanbieter nicht. Versuche es gleich noch einmal.",

  "action.signIn": "Anmelden",
  "action.signInAgain": "Erneut anmelden",
  "action.tryAgain": "Erneut versuchen",
} satisfies Record<keyof typeof en, Message>
