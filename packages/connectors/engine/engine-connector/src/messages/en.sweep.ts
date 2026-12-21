import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"
import { countOf, isOne } from "./plural.js"

/** Counts arrive formatted (`formatNumber`); a function entry puts the noun in the right number. */
export const enSweep: MessageCatalog = {
  "bpmnDiagram.ariaLabel": "BPMN process diagram",
  "bpmnDiagram.loading": "Loading diagram…",
  "bpmnDiagram.loadError": "The diagram could not be loaded.",
  "bpmnDiagram.unavailable": "The engine has no diagram for this version.",
  "bpmnDiagram.renderError":
    "The BPMN diagram cannot be rendered. Refresh the view, or open the model in your modeler.",
  "clusterDetail.affectedAcross": "in {keys}",
  "clusterDetail.affectedInstances": "Incidents",
  "clusterDetail.countedByMessage": ({ count }) =>
    isOne(count)
      ? "No engine counts incidents by a message signature, so only the newest scanned incident is counted."
      : `No engine counts incidents by a message signature, so only the newest ${String(count)} scanned are counted.`,
  "clusterDetail.firstSeen": "first seen {time}",
  "clusterDetail.kpiAffected": "Affected",
  "clusterDetail.kpiNewLastHour": "New in the last hour",
  "clusterDetail.listCapped": ({ count }) =>
    isOne(count)
      ? "The list covers the newest incident of this cluster."
      : `The list covers the newest ${String(count)} incidents of this cluster.`,
  "clusterDetail.noMatch": "No incidents match the filter.",
  "clusterDetail.noMatchingIncidents":
    "No matching incidents. The cluster may have been resolved in the meantime.",
  "clusterDetail.rowLabel": "Incident of instance {ref}",
  // Two incidents of one instance, told apart by their short id (#838).
  "clusterDetail.rowLabelApart": "Incident {incident} of instance {ref}",
  "clusterDetail.searchLabel": "Filter by business key or ID",
  "clusterDetail.searchPlaceholder": "Filter by business key or ID…",
  "clusterDetail.searchLabelId": "Filter by ID",
  "clusterDetail.searchPlaceholderId": "Filter by ID…",
  "clusterDetail.unknownKeys": "(unknown)",
  "cockpitDefs.colFailedJobs": "Jobs without retries",
  "cockpitDefs.colIncidents": "Incidents",
  "cockpitDefs.colLatestVersion": "Latest version",
  "cockpitDefs.colTenant": "Tenant",
  "cockpitDefs.deployedHint": "{count} deployed · counts span all versions",
  "cockpitDefs.emptyState":
    "No process deployed yet. Once you deploy a BPMN model, it shows up here.",
  // A Camunda 8 cluster that lists no process to the server, whose list then says nothing.
  "cockpitDefs.unjudged": "No process to show: none deployed, or Pulse may not read them.",
  "cockpitDefs.footerNoun": ({ count }) => (isOne(count) ? "process" : "processes"),
  "cockpitDefs.heading": "All processes",
  "cockpitDefs.rowLabel": "Process {name}",
  "cockpitDefs.rowLabelInTenant": "Process {name} of tenant {tenant}",
  "cockpitDefs.searchLabel": "Filter by name or key",
  "cockpitDefs.searchPlaceholder": "Filter by name or key…",
  "cockpitDefs.tableAria":
    "Deployed process definitions with running instances, jobs without retries and incidents",
  "confirmDialog.definition": "Definition",
  "confirmDialog.resolveConfirm": "Mark as resolved",
  "confirmDialog.resolveDescription":
    "The engine closes the incident. The cause stays unless you fix it first.",
  "confirmDialog.resolveTitle": "Mark this incident as resolved?",
  "confirmDialog.retryDescription":
    "Pulse sets the job's retries to 1 and marks the incident as resolved, so a worker runs the job again.",
  "confirmDialog.retryTitle": "Retry this incident?",
  "confirmDialog.working": "Working…",
  "engineHealth.clusterRowLabel": "Failures at {activity}",
  "engineHealth.clustersHeading": "Top failures, grouped by cause",
  "engineHealth.colCause": "Cause",
  "engineHealth.colIncidents": "Incidents",
  "engineHealth.kpiAffectedActivities": "Affected activities",
  "engineHealth.kpiAffectedProcesses": "Affected processes",
  "engineHealth.kpiHealth": "Health",
  "engineHealth.kpiInLastHour": "({count} new in the last hour)",
  "engineHealth.kpiOpenIncidents": "Open incidents",
  // The tile's label once the engine holds root incidents outside any process, a line of their own.
  "engineHealth.kpiOpenIncidentsInProcesses": "Open incidents in processes",
  "engineHealth.kpiOpenIncidentsAria": "Show the incidents overview",
  "engineHealth.kpiRunningInstancesAria": "Show all running instances",
  "engineHealth.scopeProcesses": ({ count }) => countOf(count, "process", "processes"),
  "engineHealth.statusCritical": "Critical",
  "engineHealth.statusStable": "Stable",
  "engineHealth.statusWarning": "Degraded",
  // Two figures after it, started then completed: "Started and completed (24h): 44 · 41".
  "engineHealth.throughput24h": "Started and completed (24h):",
  "engineHealth.throughput24hNoHistory":
    "This engine records no history, so started and completed (24h) are not counted. That needs history level activity or higher.",
  "fleet.engineCount": ({ count, list }) =>
    `${countOf(count, "engine", "engines")} · ${String(list)}`,
  "fleet.fleetAnalyses.copyHint": "Copy a prompt, then the AI runs the analysis in your chat",
  "fleet.fleetAnalyses.hint": "The AI runs these analyses in the chat",
  "fleet.fleetAnalyses.title": "Analyses across all engines",
  "fleet.landscape.colDefinitions": "Definitions",
  "fleet.landscape.colDueLater": "Jobs due later",
  "fleet.landscape.colExecutable": "Executable jobs",
  "fleet.landscape.colExternalTasks": "External tasks",
  "fleet.landscape.colFailedJobs": "Jobs without retries",
  "fleet.landscape.colIncidents": "Incidents",
  "fleet.landscape.colProcess": "Process definition",
  "fleet.landscape.colRunning": "Running",
  "fleet.landscape.colSuspended": "Suspended jobs",
  // A row of the table opens its engine: its name for a screen reader.
  "fleet.landscape.engineRow": ({ engine }) => `Engine ${String(engine)}`,
  "fleet.landscape.engines.tableLabel": "Load and job backlog per engine",
  "fleet.landscape.engines.title": "Per engine",
  "fleet.landscape.exclusiveSuffix": "({count} only here)",
  "fleet.landscape.kpiIncidents": "Open incidents",
  "fleet.landscape.kpiProcesses": "Process definitions",
  "fleet.landscape.kpiShared": "{count} on several engines",
  "fleet.landscape.matrix.hint": "running instances per engine · all versions",
  "fleet.landscape.matrix.tableLabel": "Process definitions by engine",
  "fleet.landscape.matrix.title": "What runs where",
  "fleet.landscape.mixNote":
    "Engines run different processes, so their failure rates and durations describe the process mix, not the engine. This view therefore shows counts.",
  "fleet.landscape.noAnswer":
    "The server could not read any engine, so there are no process definitions to show. Each engine's row above says why.",
  "fleet.landscape.noDefinitions": "No process definition is deployed on these engines.",
  "fleet.landscape.notDeployed": "not deployed on this engine",
  "fleet.landscape.sharedBadge": ({ count }) => `on ${countOf(count, "engine", "engines")}`,
  "fleet.landscape.title": "Process landscape",
  "fleet.landscape.unknown": "Not read from this engine: figure unknown",
  "fleet.landscape.unreadNote": ({ count, engines }) =>
    isOne(count)
      ? `No column for ${String(engines)}: its row above says why.`
      : `No columns for ${String(engines)}: their rows above say why.`,
  "historyTimeline.duration": "Duration: {duration}",
  "historyTimeline.empty":
    "This instance has no history. Check the ID, or whether the engine writes history (history level).",
  "historyTimeline.footerNoun": ({ count }) => (isOne(count) ? "activity" : "activities"),
  "historyTimeline.loadError": "Could not load the history",
  "historyTimeline.loading": "Loading activity history…",
  "historyTimeline.since": "since {time}",
  // A step named by its activity and its start, as a row action names it (F112).
  "historyTimeline.stepLabel": "{activity}, started {time}",
  // Two such steps of one activity, told apart by their own short id, else their row (#838).
  "historyTimeline.stepLabelApart": "{activity} {step}, started {time}",
  "historyTimeline.stepLabelRow": "{activity}, started {time}, row {row}",
  "incidentDetail.cause": "Cause: {activity} in {process}",
  "incidentDetail.openCause": "Open cause",
  "incidentDetail.openInstance": "Open instance",
  "incidentDetail.openInstanceIn": "Open instance in {vendor}",
  "incidentDetail.processFlowHint": "activity {activity} highlighted",
  "incidentDetail.resolved": "Marked as resolved",
  "incidentDetail.variablesHint": ({ count }) => countOf(count, "variable", "variables"),
  "incidentFailure.externalTask": "External task",
  "incidentFailure.job": "Job",
  "incidentFailure.noErrorDetails":
    "The engine returned no error details. The worker may have reported the failure without them, or the task is gone.",
  "incidentFailure.noStacktrace":
    "The engine returned no stacktrace. The job may have no exception, or the stacktrace was cleared.",
  "incidentFailure.resolveAria": "Mark incident as resolved",
  "incidentFailure.resolveButton": "Mark as resolved",
  "incidentFailure.factRetries": "Retries left",
  "incidentFailure.retryAria": "Retry job (sets retries to 1)",
  "incidentFailure.retryTaskAria": "Retry external task (sets retries to 1)",
  "incidentFailure.retryTaskButton": "Retry task",
  "incidentFailure.copyStacktrace": "Copy stacktrace",
  "incidentHistory.columnDuration": "Duration",
  "incidentHistory.tableAriaLabel": "Activity history of this process instance",
  "incidentsKpi.openSummary": ({ count, processes }) =>
    `${String(count)} open in ${countOf(processes, "process", "processes")}`,
  "incidentsKpi.openSummaryActivities": ({ count, processes, activities }) =>
    `${String(count)} open in ${countOf(processes, "process", "processes")}, ${countOf(activities, "activity", "activities")}`,
  "incidentsKpi.unjudged": "No process to count: none deployed, or Pulse may not read them",
  "incidentsList.activitiesLabel": "activities",
  "incidentsList.breakdownPartial": ({ scanned, total }) =>
    `Breakdown of the newest ${String(scanned)} of ${countOf(total, "incident", "incidents")}. Open the process for exact counts per activity.`,
  "incidentsList.firstSeen": "First seen",
  "incidentsList.groupedByProcess": "Grouped by process",
  "incidentsList.instancesCount": ({ count }) =>
    countOf(count, "running instance", "running instances"),
  "incidentsList.lastSeen": "last {time}",
  "incidentsList.noOpenIncidents": "No open incidents on this engine.",
  "incidentsList.open": "Open",
  "incidentsList.openDetailAria": "Open {name}",
  "incidentsList.searchLabel": "Filter incidents by process, activity or error message",
  "incidentsList.searchPlaceholder": "Filter incidents…",
  "incidentsList.unjudged":
    "No incidents to show: no process is deployed, or Pulse may not read the processes.",
  "instanceDetail.activate": "Activate",
  "instanceDetail.assignee": "assigned to {name}",
  "instanceDetail.cancelInstance": "Cancel instance",
  "instanceDetail.cancelReason": "Reason",
  "instanceDetail.cancelReasonHint":
    "Pulse writes it to its audit log. The cluster keeps no reason.",
  "instanceDetail.cancelReasonRequired": "Give a reason for the cancel.",
  "instanceDetail.close": "Close",
  "instanceDetail.complete": "Complete",
  "instanceDetail.confirmActivate": "Activate instance",
  "instanceDetail.confirmActivateDescription":
    "The instance continues from its current activities.",
  "instanceDetail.confirmActivateTitle": "Activate this process instance?",
  "instanceDetail.confirmCancelDescription":
    "The engine deletes the running instance and all its tokens, including the instances its call activities started. You cannot undo this.",
  "instanceDetail.confirmCancelTitle": "Cancel this process instance?",
  "instanceDetail.confirmClusterCancelDescription":
    "The cluster ends the instance and the instances it called, and its open incidents close. You cannot undo this.",
  "instanceDetail.confirmSuspend": "Suspend instance",
  "instanceDetail.confirmSuspendDescription": "The instance stops until you activate it again.",
  "instanceDetail.confirmSuspendTitle": "Suspend this process instance?",
  "instanceDetail.keepInstance": "Keep instance",
  "instanceDetail.keepRunning": "Keep running",
  "instanceDetail.keepSuspended": "Keep suspended",
  // An ended instance's variables, read from a Camunda 7 history that holds none (#574).
  "instanceDetail.noHistoricVariables":
    "This instance's history holds no variables. The engine keeps an ended instance's variables from history level audit on.",
  "instanceDetail.noOpenTasks": "No open user tasks.",
  "instanceDetail.openCaller": "Open caller {id}",
  "instanceDetail.sectionDiagram": "Process diagram",
  "instanceDetail.statusEnded": "Ended",
  "instanceDetail.suspend": "Suspend",
  "instanceDetail.tabIncidents": "Incidents",
  "instanceDetail.tabTasks": "Tasks",
  "instanceDetail.tasksAllCompleted": "All tasks completed.",
  "instanceDetail.unassigned": "unassigned",
  "instanceSections.cancelEditing": "Cancel editing {name}",
  "instanceSections.columnName": "Name",
  "instanceSections.columnValue": "Value",
  "instanceSections.edit": "Edit",
  "instanceSections.invalidValue": "Invalid value: expected {type}. Fix the input and save again.",
  "instanceSections.beyondLong":
    "Outside the range of a Long, {min} to {max}. Enter a number in that range and save again.",
  "instanceSections.noVariables": "No variables",
  "instanceSections.save": "Save",
  // A variable row's controls name its variable (F112).
  "instanceSections.editOf": "Edit {name}",
  "instanceSections.saveOf": "Save {name}",
  "instanceSections.valueOf": "Value of {name}",
  "instanceSections.variablesTableLabel": "Process instance variables",
  "jobPanel.badgeTotal": "{count} total",
  "jobPanel.colCreated": "Created",
  "jobPanel.inProcess": "in {process}",
  "jobPanel.colRetries": "Retries",
  "jobPanel.footerNoun": ({ count }) => (isOne(count) ? "job" : "jobs"),
  "jobPanel.noJobs": "No jobs in this selection.",
  "jobPanel.titleFor": ({ engine }) => `${String(engine)} · Jobs`,
  "procIncTable.loading": "Loading incidents…",
  "processInstances.allVersions": "all versions",
  "processInstances.chipWithIncidents": "With incident",
  "processInstances.colBusinessKey": "Business key / ID",
  "processInstances.colVersion": "Version",
  "processInstances.footerNoun": ({ count }) => (isOne(count) ? "instance" : "instances"),
  "processInstances.loadError": "Could not load the process instances",
  "processInstances.noMatch": "No instances match the filter.",
  "processInstances.noMatchSearch":
    "The search finds part of a business key or the whole ID. Check upper and lower case.",
  "processInstances.noRunningInstances": "No running instances for this process definition.",
  "processInstances.noTenant": "No tenant",
  "processInstances.openProcessAria": "Open process {key}",
  "processInstances.openProcessVersionAria": "Open process {key}, version {version}",
  "processInstances.rowLabel": "Instance {name}",
  "processInstances.runningCount": "{count} running",
  "processInstances.searchLabel": "Search instances by business key or ID",
  "processInstances.searchPlaceholder": "Search instances…",
  "processInstances.tableAriaLabel": "Running instances of {name}",
  "processInstances.tenant": "Tenant {tenant}",
  "procIncEmpty.noOpenIncidentsInEngine": "No open incidents on the engine.",
  "procIncEmpty.noOpenIncidentsOnProcess": "No open incidents on {processName}",
  "procIncEmpty.otherProcessesHaveIncidents": "Other processes have open incidents:",
  "procIncEmpty.siblingsUnavailable":
    "Could not check other processes for open incidents. Look at the incidents overview.",
  // A Camunda 8 cluster's counts per element: read on another version's diagram, or not at all.
  // Their captions on another version's diagram than the latest name it without "latest".
  "procIncFlow.countsDiagramVersion": "diagram v{version}",
  "procIncFlow.countsOtherVersion":
    "The counts are of version {version}: a version was deployed while this view read the process.",
  "procIncFlow.countsRunningCaption": ({ version, count }) =>
    `diagram v${String(version)} · running now, counts span ${countOf(count, "version", "versions")}`,
  "procIncFlow.countsUnread":
    "Pulse could not count this process's elements on their own, so the diagram shows no counts.",
  "procIncFlow.diagramVersion": "diagram v{version} (latest)",
  "procIncFlow.heatAria": "BPMN process diagram with the throughput as heat",
  "procIncFlow.heatRange": "{min} to {max}",
  "procIncFlow.historyNotKept":
    "The engine keeps no history of this process (a history time to live of 0 days), so there is no throughput to show.",
  "procIncFlow.modeAria": "Process flow display",
  "procIncFlow.modeIncidents": "Incidents",
  "procIncFlow.modeRunning": "Running",
  "procIncFlow.modeThroughput": "Throughput",
  "procIncFlow.modeThroughputWindow": "30 days",
  "procIncFlow.noHistory":
    "This engine records no history. Throughput needs history level activity or higher.",
  "procIncFlow.noneRunning": "No instance of this process is running right now.",
  "procIncFlow.noneStarted": "No instance of this process started since {date}, {time}.",
  "procIncFlow.olderVersionsOnly": "only in older versions",
  "procIncFlow.runningCaption": ({ version, count }) =>
    `diagram v${String(version)} (latest) · running now, counts span ${countOf(count, "version", "versions")}`,
  "procIncFlow.runningLoadError": "Could not load what is running.",
  "procIncFlow.throughputCaption": ({ version, count, date, time, versions }) =>
    `diagram v${String(version)} (latest) · ${countOf(count, "instance", "instances")} started since ${String(date)}, ${String(time)}, on ${countOf(versions, "version", "versions")}`,
  "procIncFlow.throughputCapped": ({ days }) =>
    `The window covers only ${countOf(days, "day", "days")}: the engine keeps the history that long.`,
  "procIncFlow.throughputCluster":
    "Throughput needs what each element passed in 30 days, which Pulse does not read from a Camunda 8 cluster.",
  "procIncFlow.throughputLoadError": "Could not load the throughput.",
  "procIncFlow.throughputNote":
    "Read from the engine's history (history level activity or higher) at {time}, kept for an hour.",
  "procIncFlow.throughputUncounted": ({ count }) =>
    `Not counted: ${countOf(count, "instance", "instances")} started in the window on older or no longer deployed versions.`,
  // A container a Camunda 8 cluster left undivided: its incidents together, the split unknown.
  "procIncFlow.undividedTogether": ({ count }) =>
    `${countOf(count, "incident", "incidents")} together, here, inside it and in called instances`,
  "procIncFlow.valuesColCalledIncidents": "In called instances",
  "procIncFlow.valuesColFailedJobs": "Jobs without retries",
  "procIncFlow.valuesColIncidents": "Incidents",
  "procIncFlow.valuesColOpenTasks": "Open user tasks",
  "procIncFlow.valuesColPassed": "Passes",
  "procIncFlow.valuesColRunning": "Running",
  "procIncFlow.valuesTitle": "Values per activity",
  "procIncHeader.allVersions": "all versions",
  "procIncHeader.tenant": ({ tenant }) => `Tenant ${String(tenant)}`,
  "procIncHeader.lastEvent": "last event {time}",
  "procIncHeader.viewRunningInstances": "View running instances",
  "procIncKpi.failedJobs": "Jobs without retries",
  "procIncKpi.olderVersionsOnly": "+{count} only in older versions",
  "procIncKpi.openIncidents": "Open incidents",
  "procIncKpi.overview": "Process health",
  "procIncKpi.runningAria": "View running instances of {name}",
  "procIncKpi.failedJobsAria": "View jobs without retries of {name}",
  "procIncList.clusterNote":
    "Pulse could not tell this cluster's incidents by activity. The process flow above counts them per element, and Running lists every element, those only older versions have too.",
  "procIncList.clusterNoteUncounted":
    "Pulse could not tell this cluster's incidents by activity, and the process flow above shows no counts per element. Look at the incidents overview.",
  "procIncList.groupedHeading": "Incidents by activity",
  "procIncList.noIncidentsNote": "No open incidents on {processName}.",
  "procIncSummary.firstSeen": "first seen",
  "procIncSummary.latest": "latest",
  "procIncTable.columnTime": "Time",
  "procIncTable.resolve": "Mark as resolved",
  "procIncTable.resolved": "Marked as resolved",
  "procIncTable.retryHint":
    "Sets retries to 1. Incidents of this type clear with a retry, not by marking them resolved.",
  "procIncTable.retryIncidentHint":
    "Sets the job's retries to 1 and marks the incident as resolved, so a worker runs the job again.",
  "procIncTable.tableLabel": "Incidents in this activity",
  "procIncTable.tableLabelInstance": "Incidents of this instance",
  "taskForm.addVariable": "Add variable",
  "taskForm.cancel": "Cancel",
  "taskForm.complete": "Complete task",
  "taskForm.completing": "Completing…",
  "taskForm.empty": "This task has no form.",
  "taskForm.errorInvalid":
    "Invalid value for {name}: expected {type}. Fix the input, then complete the task.",
  "taskForm.errorBeyondLong":
    "{name} is outside the range of a Long, {min} to {max}. Enter a number in that range, then complete the task.",
  "taskForm.errorRequired": "Pick a value for {name} before you complete the task.",
  // A variable added by hand that the form cannot take: said at its name or its value.
  "taskForm.errorEntryName": "Name this variable, or remove it.",
  "taskForm.errorEntryField":
    "The form has a field {name} already. Rename this variable, or remove it.",
  "taskForm.errorEntryTwice": "You added {name} above already. Rename this one, or remove it.",
  "taskForm.errorEntryValue": "Enter a value for {name}, or remove the variable.",
  "taskForm.entry": "Added variable {number}",
  "taskForm.removeEntry": "Remove added variable {number}",
  "taskForm.externalForm":
    "This task uses its own form ({formKey}), which does not render here. Open it in the Tasklist, or add the variables by hand.",
  "taskForm.loadError": "Could not load the task form",
  "taskForm.loading": "Loading task form…",
  "taskForm.resolved":
    "The task was delegated, so it goes back to {owner} instead of being completed. It stays open.",
  "taskForm.required": "required",
  "taskForm.variableName": "Variable name",
  "taskForm.variableType": "Variable type",
  "taskForm.variableValue": "Variable value",
  // A Boolean value on screen (task form choice, variables table).
  "value.no": "No",
  "value.yes": "Yes",
  "viewState.retry": "Try again",
  "engineHealth.titleFor": ({ engine }) => `${String(engine)} · Overview`,
  "engineHealth.statusNothingDeployed": "Empty",
  // A Camunda 8 cluster that lists no process to the server: no verdict, as the web app says it.
  "engineHealth.unjudged": "No process to judge: none deployed, or Pulse may not read them",
  "engineHealth.openIncidents": "View incidents",
  "engineHealth.refreshFailedTitle": "This overview is not current",
  "engineHealth.refreshFailedHint": "It shows the last state that could be read. Try again.",
  "incidentsKpi.titleFor": ({ engine }) => `${String(engine)} · Incidents`,
  "incidentsList.moreActions": ({ name }) => `More actions for ${String(name)}`,
  "rowAction.more": "More actions",
  // A row's further action named by its row, the action's own words first (F112).
  "rowAction.of": "{action} ({row})",
  "procIncTable.rowLabelElement": "Incident at {element}, {time}",
  "procIncTable.rowLabelInstance": "Incident of instance {name}",
  "procIncTable.rowLabelCopy": "Incident at {element} in the called instance {id}, {time}",
  "procIncTable.rowLabelCopyUnread": "Incident in a called instance, {time}",
  // Two rows that read alike, each led by the short id of the incident it opens (#838).
  "procIncTable.rowLabelElementApart": "Incident {incident} at {element}, {time}",
  "procIncTable.rowLabelInstanceApart": "Incident {incident} of instance {name}",
  "procIncTable.rowLabelCopyApart":
    "Incident {incident} at {element} in the called instance {id}, {time}",
  "procIncTable.rowLabelCopyUnreadApart": "Incident {incident} in a called instance, {time}",
  "procIncTable.inCalledInstance": "in {activity} · {id}",
  "procIncTable.openCalledInstance": "Open the called instance {id}",
  "jobPanel.scopeLabel": "Show jobs",
  "jobPanel.scopeWithoutRetries": "Without retries",
  "jobPanel.badgeWithoutRetries": "{count} without retries",
  "jobPanel.rowLabel": "Job at {activity}, instance {instance}",
  "jobPanel.rowLabelJob": "Job {job}, instance {instance}",
  // Two jobs of one activity in one instance (a multi-instance activity's), told apart (#838).
  "jobPanel.rowLabelApart": "Job {job} at {activity}, instance {instance}",
  "jobPanel.jobId": "Job ID",
  "jobPanel.copyHint": "Enter opens the job's instance, Ctrl or Cmd+C copies its job ID.",
  "incidentsList.activityTableLabel": "Incidents of {process} by activity",
  "incidentsList.activityRowLabel": "Incidents at {activity}",
  "incidentsList.colIncidents": "Incidents",
  "incidentFailure.factLocatedIn": "Located in",
  "historyTimeline.assignedTo": "assigned to {assignee}",
  "countAlarm.openIncidents": "Has open incidents",
  "countAlarm.jobsWithoutRetries": "Has jobs without retries",
  "countAlarm.noRetriesLeft": "No retries left",
  "countAlarm.retriesLeft": "Failed, the engine tries again",
  "processInstances.scopeLabel": "Show instances",
  // A Camunda 8 cluster's instance and its history (#767 C5): an instance it holds none of, a
  // version's diagram it no longer answers, a value it cut off, and its newest steps.
  "instanceDetail.unknownTitle": ({ id, engine }) =>
    `Instance ${String(id)} isn't on ${String(engine)}`,
  "instanceDetail.unknownHint":
    "The engine holds no instance with this ID, running or ended. Check the ID.",
  "instanceDetail.diagramUnread":
    "The engine didn't return this version's diagram. It may no longer hold the version.",
  "instanceSections.cutOff": "cut off",
  "historyTimeline.newestSteps": ({ shown, total }) =>
    `The newest ${String(shown)} of ${countOf(total, "activity", "activities")}`,
  // Where a cluster's instance waits, in the words of the web app's waiting table.
  "instanceWaits.title": "Waiting at",
  "instanceWaits.tableLabel": "Where the instance waits",
  "instanceWaits.columnElement": "Element",
  "instanceWaits.columnKind": "Kind",
  "instanceWaits.columnDetail": "Detail",
  "instanceWaits.columnSince": "Since",
  "instanceWaits.empty": "This instance isn't waiting anywhere.",
  "instanceWaits.kind.userTask": "User task",
  "instanceWaits.kind.workerTask": "Worker task",
  "instanceWaits.kind.asyncContinuation": "Async continuation",
  "instanceWaits.kind.timer": "Timer",
  "instanceWaits.kind.message": "Message",
  "instanceWaits.kind.signal": "Signal",
  "instanceWaits.kind.other": "Waiting",
  "instanceWaits.assignedTo": "Assigned to {assignee}",
  "instanceWaits.unassigned": "Unassigned",
  "instanceWaits.task": "task {task}",
  "instanceWaits.priority": "priority {priority}",
  "instanceWaits.taskType": "Task type {taskType}",
  "instanceWaits.retriesLeft": ({ count }) => countOf(count, "retry left", "retries left"),
  "instanceWaits.due": "due {time}",
  "instanceWaits.inCalledInstance": "in called instance {id}",
}
