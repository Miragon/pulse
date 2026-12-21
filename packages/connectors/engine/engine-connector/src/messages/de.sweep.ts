import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"
import { countOf, isOne } from "./plural.js"

/** Zahlen kommen formatiert an (`formatNumber`); ein Funktionseintrag setzt das Nomen in die passende Zahl. */
export const deSweep: MessageCatalog = {
  "bpmnDiagram.ariaLabel": "BPMN-Prozessdiagramm",
  "bpmnDiagram.loading": "Diagramm wird geladen…",
  "bpmnDiagram.loadError": "Das Diagramm konnte nicht geladen werden.",
  "bpmnDiagram.unavailable": "Die Engine hat für diese Version kein Diagramm.",
  "bpmnDiagram.renderError":
    "Das BPMN-Diagramm lässt sich nicht darstellen. Aktualisiere die Ansicht, oder öffne das Modell in deinem Modeler.",
  "clusterDetail.affectedAcross": "in {keys}",
  "clusterDetail.affectedInstances": "Incidents",
  "clusterDetail.countedByMessage": ({ count }) =>
    isOne(count)
      ? "Keine Engine zählt Incidents nach einer Meldungssignatur, darum ist nur der neueste gelesene gezählt."
      : `Keine Engine zählt Incidents nach einer Meldungssignatur, darum sind nur die neuesten ${String(count)} gelesenen gezählt.`,
  "clusterDetail.firstSeen": "zuerst gesehen {time}",
  "clusterDetail.kpiAffected": "Betroffen",
  "clusterDetail.kpiNewLastHour": "Neu in der letzten Stunde",
  "clusterDetail.listCapped": ({ count }) =>
    isOne(count)
      ? "Die Liste zeigt den neuesten Incident dieses Clusters."
      : `Die Liste zeigt die neuesten ${String(count)} Incidents dieses Clusters.`,
  "clusterDetail.noMatch": "Keine Incidents passen zum Filter.",
  "clusterDetail.noMatchingIncidents":
    "Keine passenden Incidents. Der Cluster wurde vielleicht inzwischen gelöst.",
  "clusterDetail.rowLabel": "Incident der Instanz {ref}",
  // Zwei Incidents einer Instanz, durch ihre kurze ID auseinandergehalten (#838).
  "clusterDetail.rowLabelApart": "Incident {incident} der Instanz {ref}",
  "clusterDetail.searchLabel": "Nach Geschäftsschlüssel oder ID filtern",
  "clusterDetail.searchPlaceholder": "Nach Geschäftsschlüssel oder ID filtern…",
  "clusterDetail.searchLabelId": "Nach ID filtern",
  "clusterDetail.searchPlaceholderId": "Nach ID filtern…",
  "clusterDetail.unknownKeys": "(unbekannt)",
  "cockpitDefs.colFailedJobs": "Jobs ohne Versuche",
  "cockpitDefs.colIncidents": "Incidents",
  "cockpitDefs.colLatestVersion": "Neueste Version",
  "cockpitDefs.colTenant": "Mandant",
  "cockpitDefs.deployedHint": "{count} bereitgestellt · Zahlen über alle Versionen",
  "cockpitDefs.emptyState":
    "Noch kein Prozess bereitgestellt. Sobald du ein BPMN-Modell bereitstellst, steht es hier.",
  "cockpitDefs.unjudged":
    "Kein Prozess zu zeigen: keiner bereitgestellt, oder Pulse darf sie nicht lesen.",
  "cockpitDefs.footerNoun": ({ count }) => (isOne(count) ? "Prozess" : "Prozesse"),
  "cockpitDefs.heading": "Alle Prozesse",
  "cockpitDefs.rowLabel": "Prozess {name}",
  "cockpitDefs.rowLabelInTenant": "Prozess {name} des Mandanten {tenant}",
  "cockpitDefs.searchLabel": "Nach Name oder Key filtern",
  "cockpitDefs.searchPlaceholder": "Nach Name oder Key filtern…",
  "cockpitDefs.tableAria":
    "Bereitgestellte Prozessdefinitionen mit laufenden Instanzen, Jobs ohne Versuche und Incidents",
  "confirmDialog.definition": "Definition",
  "confirmDialog.resolveConfirm": "Als gelöst markieren",
  "confirmDialog.resolveDescription":
    "Die Engine schließt den Incident. Die Ursache bleibt, wenn du sie nicht vorher behebst.",
  "confirmDialog.resolveTitle": "Incident als gelöst markieren?",
  "confirmDialog.retryDescription":
    "Pulse setzt die Versuche des Jobs auf 1 und markiert den Incident als gelöst, damit ein Worker den Job neu ausführt.",
  "confirmDialog.retryTitle": "Diesen Incident neu versuchen?",
  "confirmDialog.working": "Wird ausgeführt…",
  "engineHealth.clusterRowLabel": "Fehler bei {activity}",
  "engineHealth.clustersHeading": "Häufigste Fehler, nach Ursache gruppiert",
  "engineHealth.colCause": "Ursache",
  "engineHealth.colIncidents": "Incidents",
  "engineHealth.kpiAffectedActivities": "Betroffene Aktivitäten",
  "engineHealth.kpiAffectedProcesses": "Betroffene Prozesse",
  "engineHealth.kpiHealth": "Zustand",
  "engineHealth.kpiInLastHour": "({count} neu in der letzten Stunde)",
  "engineHealth.kpiOpenIncidents": "Offene Incidents",
  // Das Label der Kachel, sobald die Engine Incidents außerhalb von Prozessen hat, eine Zeile für sich.
  "engineHealth.kpiOpenIncidentsInProcesses": "Offene Incidents in Prozessen",
  "engineHealth.kpiOpenIncidentsAria": "Incident-Übersicht anzeigen",
  "engineHealth.kpiRunningInstancesAria": "Alle laufenden Instanzen anzeigen",
  "engineHealth.scopeProcesses": ({ count }) => countOf(count, "Prozess", "Prozesse"),
  "engineHealth.statusCritical": "Kritisch",
  "engineHealth.statusStable": "Stabil",
  "engineHealth.statusWarning": "Beeinträchtigt",
  // Danach zwei Zahlen, gestartet und abgeschlossen: „Gestartet und abgeschlossen (24 Std.): 44 · 41“.
  "engineHealth.throughput24h": "Gestartet und abgeschlossen (24 Std.):",
  "engineHealth.throughput24hNoHistory":
    "Diese Engine schreibt keine Historie, deshalb sind gestartet und abgeschlossen (24 Std.) nicht gezählt. Dafür braucht es das History-Level activity oder höher.",
  "fleet.engineCount": ({ count, list }) =>
    `${countOf(count, "Engine", "Engines")} · ${String(list)}`,
  "fleet.fleetAnalyses.copyHint":
    "Kopier einen Prompt, dann führt die AI die Analyse in deinem Chat aus",
  "fleet.fleetAnalyses.hint": "Die AI führt die Analysen im Chat aus",
  "fleet.fleetAnalyses.title": "Analysen über alle Engines",
  "fleet.landscape.colDefinitions": "Definitionen",
  "fleet.landscape.colDueLater": "Später fällige Jobs",
  "fleet.landscape.colExecutable": "Ausführbare Jobs",
  "fleet.landscape.colExternalTasks": "External Tasks",
  "fleet.landscape.colFailedJobs": "Jobs ohne Versuche",
  "fleet.landscape.colIncidents": "Incidents",
  "fleet.landscape.colProcess": "Prozessdefinition",
  "fleet.landscape.colRunning": "Laufend",
  "fleet.landscape.colSuspended": "Ausgesetzte Jobs",
  // Eine Zeile der Tabelle öffnet ihre Engine: ihr Name für Screenreader.
  "fleet.landscape.engineRow": ({ engine }) => `Engine ${String(engine)}`,
  "fleet.landscape.engines.tableLabel": "Last und Job-Rückstand je Engine",
  "fleet.landscape.engines.title": "Je Engine",
  "fleet.landscape.exclusiveSuffix": "({count} nur hier)",
  "fleet.landscape.kpiIncidents": "Offene Incidents",
  "fleet.landscape.kpiProcesses": "Prozessdefinitionen",
  "fleet.landscape.kpiShared": "{count} auf mehreren Engines",
  "fleet.landscape.matrix.hint": "laufende Instanzen je Engine · alle Versionen",
  "fleet.landscape.matrix.tableLabel": "Prozessdefinitionen nach Engine",
  "fleet.landscape.matrix.title": "Was wo läuft",
  "fleet.landscape.mixNote":
    "Auf den Engines laufen unterschiedliche Prozesse. Fehlerquoten und Laufzeiten einer Engine beschreiben deshalb ihren Prozess-Mix und nicht die Engine selbst, also zeigt diese Ansicht absolute Zahlen.",
  "fleet.landscape.noAnswer":
    "Der Server konnte keine Engine lesen, deshalb gibt es keine Prozessdefinitionen zu zeigen. Warum, steht oben in der Zeile jeder Engine.",
  "fleet.landscape.noDefinitions": "Auf diesen Engines ist keine Prozessdefinition bereitgestellt.",
  "fleet.landscape.notDeployed": "auf dieser Engine nicht bereitgestellt",
  "fleet.landscape.sharedBadge": ({ count }) => `auf ${countOf(count, "Engine", "Engines")}`,
  "fleet.landscape.title": "Prozesslandschaft",
  "fleet.landscape.unknown": "Von dieser Engine nicht gelesen: Wert unbekannt",
  "fleet.landscape.unreadNote": ({ count, engines }) =>
    isOne(count)
      ? `Keine Spalte für ${String(engines)}: Warum, steht oben in ihrer Zeile.`
      : `Keine Spalten für ${String(engines)}: Warum, steht oben in ihren Zeilen.`,
  "historyTimeline.duration": "Dauer: {duration}",
  "historyTimeline.empty":
    "Zu dieser Instanz gibt es keinen Verlauf. Prüf die ID, oder ob die Engine einen Verlauf schreibt (History Level).",
  "historyTimeline.footerNoun": ({ count }) => (isOne(count) ? "Aktivität" : "Aktivitäten"),
  "historyTimeline.loadError": "Der Verlauf konnte nicht geladen werden",
  "historyTimeline.loading": "Verlauf wird geladen…",
  "historyTimeline.since": "seit {time}",
  // Ein Schritt, benannt nach seiner Aktivität und seinem Start, wie eine Zeilenaktion ihn nennt.
  "historyTimeline.stepLabel": "{activity}, gestartet {time}",
  // Zwei solche Schritte einer Aktivität, getrennt durch ihre kurze ID, sonst ihre Zeile (#838).
  "historyTimeline.stepLabelApart": "{activity} {step}, gestartet {time}",
  "historyTimeline.stepLabelRow": "{activity}, gestartet {time}, Zeile {row}",
  "incidentDetail.cause": "Ursache: {activity} in {process}",
  "incidentDetail.openCause": "Ursache öffnen",
  "incidentDetail.openInstance": "Instanz öffnen",
  "incidentDetail.openInstanceIn": "Instanz in {vendor} öffnen",
  "incidentDetail.processFlowHint": "Aktivität {activity} hervorgehoben",
  "incidentDetail.resolved": "Als gelöst markiert",
  "incidentDetail.variablesHint": ({ count }) => countOf(count, "Variable", "Variablen"),
  "incidentFailure.externalTask": "External Task",
  "incidentFailure.job": "Job",
  "incidentFailure.noErrorDetails":
    "Die Engine liefert keine Fehlerdetails. Vielleicht hat der Worker den Fehler ohne Details gemeldet, oder den Task gibt es nicht mehr.",
  "incidentFailure.noStacktrace":
    "Die Engine liefert keinen Stacktrace. Vielleicht hat der Job keine Exception, oder der Stacktrace wurde gelöscht.",
  "incidentFailure.resolveAria": "Incident als gelöst markieren",
  "incidentFailure.resolveButton": "Als gelöst markieren",
  "incidentFailure.factRetries": "Verbleibende Versuche",
  "incidentFailure.retryAria": "Job neu versuchen (setzt die Versuche auf 1)",
  "incidentFailure.retryTaskAria": "External Task neu versuchen (setzt die Versuche auf 1)",
  "incidentFailure.retryTaskButton": "Task neu versuchen",
  "incidentFailure.copyStacktrace": "Stacktrace kopieren",
  "incidentHistory.columnDuration": "Dauer",
  "incidentHistory.tableAriaLabel": "Aktivitätsverlauf dieser Prozessinstanz",
  "incidentsKpi.openSummary": ({ count, processes }) =>
    `${String(count)} offen in ${countOf(processes, "Prozess", "Prozessen")}`,
  "incidentsKpi.openSummaryActivities": ({ count, processes, activities }) =>
    `${String(count)} offen in ${countOf(processes, "Prozess", "Prozessen")}, ${countOf(activities, "Aktivität", "Aktivitäten")}`,
  "incidentsKpi.unjudged":
    "Kein Prozess zu zählen: keiner bereitgestellt, oder Pulse darf sie nicht lesen",
  "incidentsList.activitiesLabel": "Aktivitäten",
  "incidentsList.breakdownPartial": ({ scanned, total }) =>
    `Die Aufschlüsselung zeigt die neuesten ${String(scanned)} von ${countOf(total, "Incident", "Incidents")}. Öffne den Prozess für die genauen Zahlen je Aktivität.`,
  "incidentsList.firstSeen": "Zuerst gesehen",
  "incidentsList.groupedByProcess": "Nach Prozess gruppiert",
  "incidentsList.instancesCount": ({ count }) =>
    countOf(count, "laufende Instanz", "laufende Instanzen"),
  "incidentsList.lastSeen": "zuletzt {time}",
  "incidentsList.noOpenIncidents": "Keine offenen Incidents auf dieser Engine.",
  "incidentsList.open": "Öffnen",
  "incidentsList.openDetailAria": "{name} öffnen",
  "incidentsList.searchLabel": "Incidents filtern nach Prozess, Aktivität oder Fehlermeldung",
  "incidentsList.searchPlaceholder": "Incidents filtern…",
  "incidentsList.unjudged":
    "Keine Incidents zu zeigen: kein Prozess bereitgestellt, oder Pulse darf die Prozesse nicht lesen.",
  "instanceDetail.activate": "Aktivieren",
  "instanceDetail.assignee": "zugewiesen an {name}",
  "instanceDetail.cancelInstance": "Instanz abbrechen",
  "instanceDetail.cancelReason": "Grund",
  "instanceDetail.cancelReasonHint":
    "Pulse schreibt ihn in sein Audit-Log. Der Cluster speichert keinen Grund.",
  "instanceDetail.cancelReasonRequired": "Gib einen Grund für den Abbruch an.",
  "instanceDetail.close": "Schließen",
  "instanceDetail.complete": "Abschließen",
  "instanceDetail.confirmActivate": "Instanz aktivieren",
  "instanceDetail.confirmActivateDescription":
    "Die Instanz läuft an ihren aktuellen Aktivitäten weiter.",
  "instanceDetail.confirmActivateTitle": "Diese Prozessinstanz aktivieren?",
  "instanceDetail.confirmCancelDescription":
    "Die Engine löscht die laufende Instanz und alle ihre Token, auch die Instanzen, die ihre Call Activities gestartet haben. Das lässt sich nicht rückgängig machen.",
  "instanceDetail.confirmCancelTitle": "Diese Prozessinstanz abbrechen?",
  "instanceDetail.confirmClusterCancelDescription":
    "Der Cluster beendet die Instanz und die Instanzen, die sie aufgerufen hat, und schließt ihre offenen Incidents. Das lässt sich nicht rückgängig machen.",
  "instanceDetail.confirmSuspend": "Instanz aussetzen",
  "instanceDetail.confirmSuspendDescription":
    "Die Instanz bleibt stehen, bis du sie wieder aktivierst.",
  "instanceDetail.confirmSuspendTitle": "Diese Prozessinstanz aussetzen?",
  "instanceDetail.keepInstance": "Instanz behalten",
  "instanceDetail.keepRunning": "Weiterlaufen lassen",
  "instanceDetail.keepSuspended": "Ausgesetzt lassen",
  // Die Variablen einer beendeten Instanz, gelesen aus einer Camunda-7-Historie ohne Variablen (#574).
  "instanceDetail.noHistoricVariables":
    "Die Historie dieser Instanz enthält keine Variablen. Die Engine bewahrt die Variablen einer beendeten Instanz ab dem History-Level audit auf.",
  "instanceDetail.noOpenTasks": "Keine offenen Benutzeraufgaben.",
  "instanceDetail.openCaller": "Aufrufer {id} öffnen",
  "instanceDetail.sectionDiagram": "Prozessdiagramm",
  "instanceDetail.statusEnded": "Beendet",
  "instanceDetail.suspend": "Aussetzen",
  "instanceDetail.tabIncidents": "Incidents",
  "instanceDetail.tabTasks": "Aufgaben",
  "instanceDetail.tasksAllCompleted": "Alle Aufgaben abgeschlossen.",
  "instanceDetail.unassigned": "nicht zugewiesen",
  "instanceSections.cancelEditing": "Bearbeiten von {name} abbrechen",
  "instanceSections.columnName": "Name",
  "instanceSections.columnValue": "Wert",
  "instanceSections.edit": "Bearbeiten",
  "instanceSections.invalidValue":
    "Ungültiger Wert: erwartet wird {type}. Korrigier die Eingabe und speichere noch mal.",
  "instanceSections.beyondLong":
    "Außerhalb des Wertebereichs von Long, {min} bis {max}. Gib eine Zahl aus diesem Bereich ein und speichere noch mal.",
  "instanceSections.noVariables": "Keine Variablen",
  "instanceSections.save": "Speichern",
  // Die Bedienelemente einer Variablenzeile nennen ihre Variable (F112).
  "instanceSections.editOf": "{name} bearbeiten",
  "instanceSections.saveOf": "{name} speichern",
  "instanceSections.valueOf": "Wert von {name}",
  "instanceSections.variablesTableLabel": "Variablen der Prozessinstanz",
  "jobPanel.badgeTotal": "{count} gesamt",
  "jobPanel.colCreated": "Erstellt",
  "jobPanel.inProcess": "in {process}",
  "jobPanel.colRetries": "Versuche",
  "jobPanel.footerNoun": ({ count }) => (isOne(count) ? "Job" : "Jobs"),
  "jobPanel.noJobs": "Keine Jobs in dieser Auswahl.",
  "jobPanel.titleFor": ({ engine }) => `${String(engine)} · Jobs`,
  "procIncTable.loading": "Incidents werden geladen…",
  "processInstances.allVersions": "alle Versionen",
  "processInstances.chipWithIncidents": "Mit Incident",
  "processInstances.colBusinessKey": "Geschäftsschlüssel / ID",
  "processInstances.colVersion": "Version",
  "processInstances.footerNoun": ({ count }) => (isOne(count) ? "Instanz" : "Instanzen"),
  "processInstances.loadError": "Die Prozessinstanzen konnten nicht geladen werden",
  "processInstances.noMatch": "Keine Instanzen passen zum Filter.",
  "processInstances.noMatchSearch":
    "Die Suche findet einen Teil des Geschäftsschlüssels oder die ganze ID. Achte auf Groß- und Kleinschreibung.",
  "processInstances.noRunningInstances": "Keine laufenden Instanzen für diese Prozessdefinition.",
  "processInstances.noTenant": "Ohne Mandant",
  "processInstances.openProcessAria": "Prozess {key} öffnen",
  "processInstances.openProcessVersionAria": "Prozess {key} öffnen, Version {version}",
  "processInstances.rowLabel": "Instanz {name}",
  "processInstances.runningCount": "{count} laufend",
  "processInstances.searchLabel": "Instanzen suchen nach Geschäftsschlüssel oder ID",
  "processInstances.searchPlaceholder": "Instanzen suchen…",
  "processInstances.tableAriaLabel": "Laufende Instanzen von {name}",
  "processInstances.tenant": "Mandant {tenant}",
  "procIncEmpty.noOpenIncidentsInEngine": "Auf der Engine gibt es keine offenen Incidents.",
  "procIncEmpty.noOpenIncidentsOnProcess": "Keine offenen Incidents bei {processName}",
  "procIncEmpty.otherProcessesHaveIncidents": "Andere Prozesse haben offene Incidents:",
  "procIncEmpty.siblingsUnavailable":
    "Ob andere Prozesse offene Incidents haben, ließ sich nicht prüfen. Schau in die Incident-Übersicht.",
  // Die Zahlen je Element eines Camunda-8-Clusters: zu einer anderen Version gelesen, oder gar nicht.
  // Ihre Beschriftung auf dem Diagramm einer anderen als der neuesten Version nennt sie ohne „neueste“.
  "procIncFlow.countsDiagramVersion": "Diagramm v{version}",
  "procIncFlow.countsOtherVersion":
    "Die Zahlen gehören zu Version {version}: Während diese Ansicht den Prozess las, wurde eine Version bereitgestellt.",
  "procIncFlow.countsRunningCaption": ({ version, count }) =>
    `Diagramm v${String(version)} · jetzt laufend, Zahlen über ${countOf(count, "Version", "Versionen")}`,
  "procIncFlow.countsUnread":
    "Pulse konnte die Elemente dieses Prozesses nicht für sich allein zählen, darum zeigt das Diagramm keine Zahlen.",
  "procIncFlow.diagramVersion": "Diagramm v{version} (neueste)",
  "procIncFlow.heatAria": "BPMN-Prozessdiagramm, eingefärbt nach Durchlauf",
  "procIncFlow.heatRange": "{min} bis {max}",
  "procIncFlow.historyNotKept":
    "Die Engine bewahrt keine Historie dieses Prozesses auf (History Time To Live 0 Tage), deshalb gibt es keinen Durchlauf.",
  "procIncFlow.modeAria": "Anzeige des Prozessablaufs",
  "procIncFlow.modeIncidents": "Incidents",
  "procIncFlow.modeRunning": "Laufend",
  "procIncFlow.modeThroughput": "Durchlauf",
  "procIncFlow.modeThroughputWindow": "30 Tage",
  "procIncFlow.noHistory":
    "Diese Engine schreibt keine Historie. Der Durchlauf braucht das History-Level activity oder höher.",
  "procIncFlow.noneRunning": "Gerade läuft keine Instanz dieses Prozesses.",
  "procIncFlow.noneStarted": "Seit {date}, {time} ist keine Instanz dieses Prozesses gestartet.",
  "procIncFlow.olderVersionsOnly": "nur in älteren Versionen",
  "procIncFlow.runningCaption": ({ version, count }) =>
    `Diagramm v${String(version)} (neueste) · jetzt laufend, Zahlen über ${countOf(count, "Version", "Versionen")}`,
  "procIncFlow.runningLoadError": "Was gerade läuft, ließ sich nicht laden.",
  "procIncFlow.throughputCaption": ({ version, count, date, time, versions }) =>
    `Diagramm v${String(version)} (neueste) · ${countOf(count, "Instanz", "Instanzen")} seit ${String(date)}, ${String(time)} gestartet, auf ${countOf(versions, "Version", "Versionen")}`,
  "procIncFlow.throughputCapped": ({ days }) =>
    `Das Fenster umfasst nur ${countOf(days, "Tag", "Tage")}: so lange bewahrt die Engine die Historie auf.`,
  "procIncFlow.throughputCluster":
    "Der Durchlauf braucht, was jedes Element in 30 Tagen durchlaufen hat, und das liest Pulse aus einem Camunda-8-Cluster nicht.",
  "procIncFlow.throughputLoadError": "Der Durchlauf ließ sich nicht laden.",
  "procIncFlow.throughputNote":
    "Um {time} aus der Historie der Engine gelesen (History-Level activity oder höher), eine Stunde gehalten.",
  "procIncFlow.throughputUncounted": ({ count }) =>
    `Nicht gezählt: ${countOf(count, "Instanz", "Instanzen")}, im Fenster auf älteren oder nicht mehr bereitgestellten Versionen gestartet.`,
  // Ein Container, den ein Camunda-8-Cluster ungeteilt ließ: seine Incidents zusammen, die Teile unbekannt.
  "procIncFlow.undividedTogether": ({ count }) =>
    `${countOf(count, "Incident", "Incidents")} zusammen, hier, darin und in aufgerufenen Instanzen`,
  "procIncFlow.valuesColCalledIncidents": "In aufgerufenen Instanzen",
  "procIncFlow.valuesColFailedJobs": "Jobs ohne Versuche",
  "procIncFlow.valuesColIncidents": "Incidents",
  "procIncFlow.valuesColOpenTasks": "Offene Benutzeraufgaben",
  "procIncFlow.valuesColPassed": "Durchläufe",
  "procIncFlow.valuesColRunning": "Laufend",
  "procIncFlow.valuesTitle": "Werte je Aktivität",
  "procIncHeader.allVersions": "alle Versionen",
  "procIncHeader.tenant": ({ tenant }) => `Mandant ${String(tenant)}`,
  "procIncHeader.lastEvent": "letztes Ereignis {time}",
  "procIncHeader.viewRunningInstances": "Laufende Instanzen anzeigen",
  "procIncKpi.failedJobs": "Jobs ohne Versuche",
  "procIncKpi.olderVersionsOnly": "+{count} nur in älteren Versionen",
  "procIncKpi.openIncidents": "Offene Incidents",
  "procIncKpi.overview": "Prozesszustand",
  "procIncKpi.runningAria": "Laufende Instanzen von {name} anzeigen",
  "procIncKpi.failedJobsAria": "Jobs ohne Versuche von {name} anzeigen",
  "procIncList.clusterNote":
    "Pulse konnte die Incidents dieses Clusters nicht nach Aktivität aufteilen. Der Prozessablauf darüber zählt sie je Element, und „Laufend“ listet jedes Element, auch die, die nur ältere Versionen haben.",
  "procIncList.clusterNoteUncounted":
    "Pulse konnte die Incidents dieses Clusters nicht nach Aktivität aufteilen, und der Prozessablauf darüber zeigt keine Zahlen je Element. Schau in die Incident-Übersicht.",
  "procIncList.groupedHeading": "Incidents nach Aktivität",
  "procIncList.noIncidentsNote": "Keine offenen Incidents bei {processName}.",
  "procIncSummary.firstSeen": "zuerst gesehen",
  "procIncSummary.latest": "zuletzt",
  "procIncTable.columnTime": "Zeit",
  "procIncTable.resolve": "Als gelöst markieren",
  "procIncTable.resolved": "Als gelöst markiert",
  "procIncTable.retryHint":
    "Setzt die Versuche auf 1. Incidents dieses Typs verschwinden mit einem neuen Versuch, nicht durch „Als gelöst markieren“.",
  "procIncTable.retryIncidentHint":
    "Setzt die Versuche des Jobs auf 1 und markiert den Incident als gelöst, damit ein Worker den Job neu ausführt.",
  "procIncTable.tableLabel": "Incidents in dieser Aktivität",
  "procIncTable.tableLabelInstance": "Incidents dieser Instanz",
  "taskForm.addVariable": "Variable hinzufügen",
  "taskForm.cancel": "Abbrechen",
  "taskForm.complete": "Aufgabe abschließen",
  "taskForm.completing": "Wird abgeschlossen…",
  "taskForm.empty": "Für diese Aufgabe ist kein Formular hinterlegt.",
  "taskForm.errorInvalid":
    "Ungültiger Wert für {name}: erwartet wird {type}. Korrigier die Eingabe und schließ die Aufgabe dann ab.",
  "taskForm.errorBeyondLong":
    "{name} liegt außerhalb des Wertebereichs von Long, {min} bis {max}. Gib eine Zahl aus diesem Bereich ein und schließ die Aufgabe dann ab.",
  "taskForm.errorRequired": "Wähl einen Wert für {name}, bevor du die Aufgabe abschließt.",
  // Eine von Hand hinzugefügte Variable, die das Formular nicht nimmt: gesagt an Name oder Wert.
  "taskForm.errorEntryName": "Gib der Variable einen Namen oder entfern sie.",
  "taskForm.errorEntryField":
    "Das Formular hat schon ein Feld {name}. Benenn diese Variable um oder entfern sie.",
  "taskForm.errorEntryTwice":
    "{name} hast du oben schon hinzugefügt. Benenn diese Variable um oder entfern sie.",
  "taskForm.errorEntryValue": "Gib einen Wert für {name} ein oder entfern die Variable.",
  "taskForm.entry": "Hinzugefügte Variable {number}",
  "taskForm.removeEntry": "Hinzugefügte Variable {number} entfernen",
  "taskForm.externalForm":
    "Diese Aufgabe nutzt ein eigenes Formular ({formKey}), das hier nicht erscheint. Öffne es in der Tasklist, oder füg die Variablen von Hand hinzu.",
  "taskForm.loadError": "Das Formular konnte nicht geladen werden",
  "taskForm.loading": "Formular wird geladen…",
  "taskForm.resolved":
    "Die Aufgabe war delegiert und geht deshalb an {owner} zurück, statt abgeschlossen zu werden. Sie bleibt offen.",
  "taskForm.required": "erforderlich",
  "taskForm.variableName": "Variablenname",
  "taskForm.variableType": "Variablentyp",
  "taskForm.variableValue": "Variablenwert",
  // Ein Boolean auf dem Bildschirm (Auswahl im Aufgabenformular, Variablen).
  "value.no": "Nein",
  "value.yes": "Ja",
  "viewState.retry": "Erneut versuchen",
  "engineHealth.titleFor": ({ engine }) => `${String(engine)} · Übersicht`,
  "engineHealth.statusNothingDeployed": "Leer",
  // Ein Camunda-8-Cluster, der dem Server keinen Prozess nennt: kein Urteil, wie die Web-App es sagt.
  "engineHealth.unjudged":
    "Kein Prozess zu beurteilen: keiner bereitgestellt, oder Pulse darf sie nicht lesen",
  "engineHealth.openIncidents": "Incidents ansehen",
  "engineHealth.refreshFailedTitle": "Diese Übersicht ist nicht aktuell",
  "engineHealth.refreshFailedHint":
    "Sie zeigt den letzten Stand, der sich lesen ließ. Versuch es noch mal.",
  "incidentsKpi.titleFor": ({ engine }) => `${String(engine)} · Incidents`,
  "incidentsList.moreActions": ({ name }) => `Weitere Aktionen für ${String(name)}`,
  "rowAction.more": "Weitere Aktionen",
  // Eine weitere Aktion einer Zeile, nach ihrer Zeile benannt, ihre eigenen Worte zuerst (F112).
  "rowAction.of": "{action} ({row})",
  "procIncTable.rowLabelElement": "Incident an {element}, {time}",
  "procIncTable.rowLabelInstance": "Incident der Instanz {name}",
  "procIncTable.rowLabelCopy": "Incident an {element} in der aufgerufenen Instanz {id}, {time}",
  "procIncTable.rowLabelCopyUnread": "Incident in einer aufgerufenen Instanz, {time}",
  // Zwei Zeilen, die gleich lauten, jede angeführt von der kurzen ID ihres Incidents (#838).
  "procIncTable.rowLabelElementApart": "Incident {incident} an {element}, {time}",
  "procIncTable.rowLabelInstanceApart": "Incident {incident} der Instanz {name}",
  "procIncTable.rowLabelCopyApart":
    "Incident {incident} an {element} in der aufgerufenen Instanz {id}, {time}",
  "procIncTable.rowLabelCopyUnreadApart":
    "Incident {incident} in einer aufgerufenen Instanz, {time}",
  "procIncTable.inCalledInstance": "in {activity} · {id}",
  "procIncTable.openCalledInstance": "Aufgerufene Instanz {id} öffnen",
  "jobPanel.scopeLabel": "Jobs zeigen",
  "jobPanel.scopeWithoutRetries": "Ohne Versuche",
  "jobPanel.badgeWithoutRetries": "{count} ohne Versuche",
  "jobPanel.rowLabel": "Job bei {activity}, Instanz {instance}",
  "jobPanel.rowLabelJob": "Job {job}, Instanz {instance}",
  // Zwei Jobs einer Aktivität in einer Instanz, durch ihre kurze ID auseinandergehalten (#838).
  "jobPanel.rowLabelApart": "Job {job} bei {activity}, Instanz {instance}",
  "jobPanel.jobId": "Job-ID",
  "jobPanel.copyHint": "Enter öffnet die Instanz des Jobs, Strg oder Cmd+C kopiert seine Job-ID.",
  "incidentsList.activityTableLabel": "Incidents von {process} nach Aktivität",
  "incidentsList.activityRowLabel": "Incidents bei {activity}",
  "incidentsList.colIncidents": "Incidents",
  "incidentFailure.factLocatedIn": "Ursprung",
  "historyTimeline.assignedTo": "zugewiesen an {assignee}",
  "countAlarm.openIncidents": "Hat offene Incidents",
  "countAlarm.jobsWithoutRetries": "Hat Jobs ohne Versuche",
  "countAlarm.noRetriesLeft": "Keine Versuche mehr",
  "countAlarm.retriesLeft": "Fehlgeschlagen, die Engine versucht es erneut",
  "processInstances.scopeLabel": "Instanzen zeigen",
  // Instanz und Verlauf auf einem Camunda-8-Cluster (#767 C5).
  "instanceDetail.unknownTitle": ({ id, engine }) =>
    `Instanz ${String(id)} gibt es auf ${String(engine)} nicht`,
  "instanceDetail.unknownHint":
    "Die Engine kennt keine Instanz mit dieser ID, weder laufend noch beendet. Prüf die ID.",
  "instanceDetail.diagramUnread":
    "Die Engine hat das Diagramm dieser Version nicht geliefert. Vielleicht hat sie die Version nicht mehr.",
  "instanceSections.cutOff": "gekürzt",
  "historyTimeline.newestSteps": ({ shown, total }) =>
    `Die neuesten ${String(shown)} von ${countOf(total, "Aktivität", "Aktivitäten")}`,
  // Wo die Instanz eines Clusters wartet, in den Worten der Wartetabelle der Web-App.
  "instanceWaits.title": "Wartet an",
  "instanceWaits.tableLabel": "Wo die Instanz wartet",
  "instanceWaits.columnElement": "Element",
  "instanceWaits.columnKind": "Art",
  "instanceWaits.columnDetail": "Detail",
  "instanceWaits.columnSince": "Seit",
  "instanceWaits.empty": "Diese Instanz wartet nirgends.",
  "instanceWaits.kind.userTask": "Benutzeraufgabe",
  "instanceWaits.kind.workerTask": "Worker-Aufgabe",
  "instanceWaits.kind.asyncContinuation": "Asynchroner Job",
  "instanceWaits.kind.timer": "Timer",
  "instanceWaits.kind.message": "Nachricht",
  "instanceWaits.kind.signal": "Signal",
  "instanceWaits.kind.other": "Wartet",
  "instanceWaits.assignedTo": "Zugewiesen an {assignee}",
  "instanceWaits.unassigned": "Nicht zugewiesen",
  "instanceWaits.task": "Aufgabe {task}",
  "instanceWaits.priority": "Priorität {priority}",
  "instanceWaits.taskType": "Aufgabentyp {taskType}",
  "instanceWaits.retriesLeft": ({ count }) =>
    `${String(count)} ${isOne(count) ? "Versuch" : "Versuche"} übrig`,
  "instanceWaits.due": "fällig {time}",
  "instanceWaits.inCalledInstance": "in aufgerufener Instanz {id}",
}
