import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"
import { countOf, isOne } from "./plural.js"

/** The fallback locale: every key MUST exist here. */
export const en: MessageCatalog = {
  // Words several views say alike, one entry each.
  "common.loading": "Loading…",
  "common.noData": "No data available",
  "common.actions": "Actions",
  "common.activity": "Activity",
  "common.running": "Running",
  "common.process": "Process",
  "common.instance": "Instance",
  "common.crossEngine": "Cross-engine overview",
  "common.stateRunning": "Running",
  "common.stateSuspended": "Suspended",
  "common.stateCancelled": "Cancelled",
  "common.stateCompleted": "Completed",
  "common.history": "History",
  "common.errorMessage": "Error message",
  "common.runningInstances": "Running instances",
  "common.retryScheduled": "Retry scheduled",
  "common.incident": "Incident",
  "common.engine": "Engine",
  "common.jobsWithoutRetries": "Jobs without retries",
  "common.openIncidents": "Open incidents",
  "common.keepOpen": "Keep open",
  "common.type": "Type",
  "common.businessKey": "Business key",
  "common.noProcessMatch": "No processes match the filter.",
  "common.noBpmnDiagram": "No BPMN diagram available",
  "common.noIncidents": "No open incidents.",
  "common.processFlow": "Process flow",
  "common.viewProcess": "View process",
  "common.activityTree": "Activity tree",
  "common.variables": "Variables",
  "common.stacktrace": "Stacktrace",
  "common.started": "Started",
  "common.state": "State",
  "common.retryJob": "Retry job",
  "common.error": "Error",
  "common.occurred": "Occurred",
  "common.startedAt": "Started {time}",
  "common.all": "All",
  "common.environment": "Environment",
  "common.processInstance": "Process instance",
  "common.instances": "Instances",
  "common.refresh": "Refresh",
  "common.refreshing": "Refreshing…",
  "common.retry": "Retry",
  "common.resolve": "Mark as resolved",
  "common.resolved": "Marked as resolved",
  "common.incidentNoun": ({ count }) => (isOne(count) ? "incident" : "incidents"),
  "common.activityCount": ({ count }) => countOf(count, "activity", "activities"),
  "common.openIncidentCount": ({ count }) => countOf(count, "open incident", "open incidents"),
  "cockpit.section.overview": "Overview",
  "cockpit.section.incidents": "Incidents",
  "cockpit.section.jobs": "Jobs",
  // The {id} arrives pre-truncated (kit `truncate` appends the ellipsis).
  "cockpit.crumb.instance": ({ id }) => `Instance ${String(id)}`,
  "cockpit.crumb.incident": ({ id }) => `Incident ${String(id)}`,
  "cockpit.crumb.cluster": ({ activity }) => String(activity),
  "cockpit.crumb.processInTenant": ({ process, tenant }) =>
    `${String(process)} · Tenant ${String(tenant)}`,
  "cockpit.crumb.incidentAt": ({ activity }) => `Incident at ${String(activity)}`,
  "cockpit.loading.engines": "Loading engines…",
  "cockpit.empty.enginesTitle": "No engines configured",
  "cockpit.empty.engines":
    "Ask your administrator to add an engine to the server configuration. Then it shows up here.",
  "cockpit.signature": "Pulse",
  "cockpit.aria.breadcrumb": "Breadcrumb",
  "cockpit.aria.sections": "Cockpit sections",
  "cockpit.aria.activeEngine": "Selected engine",
  "cockpit.aria.engineSwitchHint": "Choose an engine, then press Enter to switch to it.",
  "cockpit.landing.title": "Operations Cockpit",
  "cockpit.landing.subtitle": ({ count }) =>
    `${countOf(count, "engine", "engines")} configured. Pick one to work with.`,
  "cockpit.landing.subtitle.env": ({ count, envCount }) =>
    `${countOf(count, "engine", "engines")} in ${countOf(envCount, "environment", "environments")}. Pick one to work with.`,
  "cockpit.landing.subtitle.boards": ({ count, boardCount }) =>
    `${countOf(count, "engine", "engines")} and ${countOf(boardCount, "board", "boards")}. Pick one to work with.`,
  "cockpit.landing.envLabel": ({ env }) => `Environment ${String(env).toUpperCase()}`,
  "cockpit.landing.default": "default",
  "cockpit.landing.status.loading": "loading…",
  "cockpit.landing.status.notLoaded": "not loaded",
  "cockpit.landing.status.refused": "profile refused",
  "cockpit.landing.status.unreachable": "unreachable",
  // describeError's 401 and 403 in short: the engine answered, so it is not unreachable.
  "cockpit.landing.status.unauthorized": "credentials rejected",
  "cockpit.landing.status.forbidden": "access denied",
  "cockpit.landing.status.empty": "empty",
  // A Camunda 8 cluster that lists no process to the server: none deployed, or none it may read.
  "cockpit.landing.status.unjudged": "no process to judge",
  "cockpit.landing.status.incidents": ({ count }) => countOf(count, "incident", "incidents"),
  // Its processes hold none, its state judged these: a line of their own, never "no incidents".
  "cockpit.landing.status.outside": ({ count }) =>
    `${countOf(count, "incident", "incidents")} outside any process`,
  "cockpit.landing.status.failedJobs": ({ count }) =>
    countOf(count, "job without retries", "jobs without retries"),
  "cockpit.landing.status.idle": "no running instances",
  "cockpit.landing.status.healthy": "no incidents",
  "cockpit.landing.engines": "Engines",
  "cockpit.landing.boards": "Boards",
  // A board file that gives no board: refused, as a profile the server cannot use.
  "cockpit.landing.boardRefused": ({ count }) =>
    `file refused: ${countOf(count, "problem", "problems")}`,
  "cockpit.landing.boardRefusedHint":
    "Pulse shows no board for a refused file. The file's problems are in the log the server writes at startup, and whoever runs the server can fix the file.",
  "cockpit.crumb.allEngines": "All engines",
  "cockpit.engineGone": ({ engineId }) =>
    `Engine ${String(engineId)} is no longer configured on this server.`,
  // After an engine switch: the process the view showed is not on the new engine.
  "cockpit.processGone": ({ process, engineId }) =>
    `${String(process)} isn't deployed on ${String(engineId)}.`,
  // An engine of another dialect: its landing row where its overview does not read it, the one
  // state of a route that does not read it (BoardsOnlyEngineGate, `sections` the head's sections
  // that do, in their words) and the cross-engine view's line.
  "cockpit.landing.status.onBoards": ({ product }) => `${String(product)}, on boards`,
  "cockpit.landing.status.onNoBoard": ({ product }) => `${String(product)}, on no board yet`,
  "cockpit.boardsOnly.title": ({ engine, product }) =>
    `${String(engine)} is a ${String(product)} engine`,
  "cockpit.boardsOnly.onBoards": ({ sections }) =>
    `This view reads Camunda 7 engines only. Open ${String(sections)} instead, or a board that names it.`,
  "cockpit.boardsOnly.noBoard": ({ sections }) =>
    `This view reads Camunda 7 engines only. Open ${String(sections)} instead.`,
  "cockpit.boardsOnly.boards": ({ engine }) => `Boards that name ${String(engine)}`,
  "cockpit.boardsOnly.webApp": ({ webApp }) => `You can also open it in ${String(webApp)}.`,
  // The engines' ids follow, each kept whole on its line.
  "fleet.boardsOnly": ({ product }) =>
    `${String(product)}, in its own overview but not in this one:`,
  // A Camunda 8 cluster's instance list (#767 C3): its search matches a whole business key, its
  // suspension is unread, and a cluster that lists no process to the server lists nothing.
  "processInstances.searchLabelCluster": "Search instances by their whole business key",
  "processInstances.searchPlaceholderCluster": "Search by whole business key…",
  "processInstances.noMatchSearchCluster":
    "The search finds a whole business key, never a part of one. Check upper and lower case.",
  "processInstances.suspendedUnread":
    "Pulse doesn't read a Camunda 8 cluster's suspended instances.",
  // A list by an exact business key or variable conditions (#980) reads as a cluster's: no
  // suspension, and conditions an engine refuses say so in the list's place.
  "processInstances.suspendedUnreadConditions":
    "A list by conditions doesn't read suspension. Remove them to see suspended instances.",
  "processInstances.operatorLike": "matches",
  "processInstances.refused": "The engine can't search by these conditions",
  "processInstances.refusedHint": "Nothing was read. Clear the conditions.",
  "processInstances.clearConditions": "Clear conditions",
  // The entry of a condition (#980): a key, the business key by default or a variable's name, then
  // the search or an operator and a value.
  "processInstances.conditionKey": "Search or filter by",
  "processInstances.operator": "Operator",
  "processInstances.valuePlaceholder": '42, true or "text"',
  "processInstances.valueMissing": 'Enter a value, or "" for empty text.',
  "processInstances.addCondition": "Add condition",
  "processInstances.clearKey": "Clear key",
  "processInstances.conditionsMost": ({ count }) =>
    `This list takes at most ${countOf(count, "condition", "conditions")}. Remove one to add another.`,
  "processInstances.namesNoProcess": "Variables filter the list of one process.",
  "processInstances.namesNone": "The newest instances hold no variables.",
  "processInstances.namesError": "Could not load the variable names",
  // A list by conditions searches whole keys, and of a key in several tenants one, where the list
  // without them searches parts of keys and spans every tenant (#980).
  "processInstances.wholeKeyOnly":
    "With conditions, the search finds a whole business key, never a part of one.",
  "processInstances.oneTenant":
    "Conditions search only these instances: {tenant}. For another tenant, open its process from the overview.",
  "processInstances.unlisted":
    "No instances to show: no process deployed, or Pulse may not read them.",
  // The incident types Camunda 7 raises itself (incidentTypeWords), as the extension words them.
  "incident.type.failedJob": "Failed job",
  "incident.type.failedExternalTask": "Failed external task",
}
