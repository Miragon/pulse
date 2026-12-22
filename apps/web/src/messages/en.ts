import type { MessageCatalog } from "@miragon/pulse-widget-shell/widgets"

/**
 * The web app's own words in English: its frame and its navigation, its notices, the chrome of its
 * screens (their bars and states; the blocks word their tables) and the signed-out page.
 */
export const en = {
  "frame.product": "Pulse",
  "frame.signedInAs": "Signed in as {name}",
  "frame.signOut": "Sign out",
  "frame.signingOut": "Signing out…",
  "frame.skipToContent": "Skip to content",
  "title.page": "{page} · Pulse",

  "nav.label": "Pulse",
  "nav.start": "Start",
  "nav.engines": "Engines",
  "nav.boards": "Boards",
  "nav.section.processes": "Processes",
  "nav.section.incidents": "Incidents",
  "nav.section.jobs": "Jobs",
  "nav.boardsOnly": "boards only",
  "nav.refused": "refused",
  "nav.enginesFailed": "The engines couldn't be loaded. Reload the page.",
  "nav.menu": "Menu",
  "nav.search.label": "Find an instance",
  "nav.search.placeholder": "Find an instance",
  "nav.search.hint": "ID or business key, exact",
  "nav.search.tooLong": ({ most }: Readonly<Record<string, unknown>>) =>
    `An ID or business key has at most ${String(most)} ${String(most) === "1" ? "character" : "characters"}. Shorten the text to search.`,
  "nav.close": "Close menu",
  "title.board": "Board {board} · Pulse",

  "notice.ended.title": "Your session has ended",
  "notice.ended.detail": "Sign in again to go on where you left off.",
  "notice.changed.title": "You signed in again in another tab",
  "notice.changed.detail": "This page still shows your earlier session. Reload it to go on.",
  "notice.signOutFailed.title": "Sign-out didn't go through",
  "notice.signOutFailed.detail": "Pulse kept your session. Try again.",
  "notice.signInAgain": "Sign in again",
  "notice.reload": "Reload page",

  "page.ended.title": "Your session has ended",
  "page.ended.description": "Sign in again to open this page.",
  "page.unreachable.title": "Pulse doesn't answer",
  "page.unreachable.description": "Your session couldn't be read. Try again in a moment.",

  "screen.refresh": "Refresh",
  "screen.refreshing": "Refreshing…",
  "screen.copyLink": "Copy link",
  "screen.copyLinkTitle": "Copy the link to this view as it is now",
  "screen.link": "link",
  "screen.refreshFailed": "Couldn't refresh this view",
  "screen.refreshStale": "You're seeing the last loaded state.",
  "screen.productUnknown": "The engine didn't say what it is",
  "screen.engine.loading": "Loading the processes of {engine}…",
  "screen.engine.failed": "The processes of {engine} couldn't be loaded",
  "screen.cluster.floor.title": "Pulse reads Camunda {floor} or newer",
  "screen.cluster.floor.detail":
    "The cluster of {engine} is on Camunda {runs}. Ask whoever runs it to update it to {floor} or newer.",
  "screen.cluster.storage.title": "The cluster of {engine} has no secondary storage",
  "screen.cluster.storage.detail":
    "Pulse reads the cluster's search API, which needs secondary storage such as Elasticsearch, OpenSearch or a relational database. Ask whoever runs the cluster to set one up.",

  "screen.instance.loading": "Loading instance {instance}…",
  "screen.instance.failed": "Instance {instance} couldn't be loaded",
  "screen.instance.unknown.title": "Instance {instance} isn't on engine {engine}",
  "screen.instance.unknown.description":
    "The engine knows no such instance, running or ended. Check the address, or find the instance among the engine's processes.",
  "screen.instance.unknown.processes": "Processes of {engine}",
  "screen.instance.id": "instance ID",
  "screen.instance.details": "Instance details",
  "screen.instance.split": "Resize diagram and details",
  "screen.instance.truncated": "Some lists are cut off, so Pulse shows only part of them.",
  "screen.instance.noIncidents": "This instance has no open incidents.",

  "screen.process.loading": "Loading process {process}…",
  "screen.process.inTenant": "{engine} · Tenant {tenant}",
  "screen.process.failed": "Process {process} couldn't be loaded",
  "screen.process.unknown.title": "Process {process} isn't on engine {engine}",
  "screen.process.unknown.inTenant":
    "Process {process} isn't in tenant {tenant} on engine {engine}",
  "screen.process.unknown.description":
    "The engine has no version of this process. Check the address, or find the process among the engine's processes.",
  "screen.process.unknown.processes": "Processes of {engine}",
  "screen.process.versionMissing": "Version {version} of this process isn't on the engine",
  "screen.process.versionShown": "Pulse shows v{shown}, the latest version.",
  "screen.process.statisticsUnread":
    "The counts on the diagram couldn't be loaded. Refresh to try again.",
  "screen.process.callsUnread":
    "The processes this version calls couldn't be loaded. Refresh to try again.",
  "screen.process.split": "Resize diagram and instances",
  "screen.process.incidents": "Incidents of this process",
  "screen.process.instances": "Instance list",
  "screen.process.list.loading": "Loading the instances…",
  "screen.process.list.failed": "The instances couldn't be loaded",
  "screen.process.list.refused": "The engine can't search with these variable conditions",
  "screen.process.list.tooMany":
    "This engine takes at most {max} variable conditions. Remove conditions above to list the instances.",
  "screen.process.list.clear": "Clear variable conditions",
  "screen.process.more.failed": "More instances couldn't be loaded",

  "screen.start.title": "All engines",
  "screen.start.engines": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 engine" : `${String(count)} engines`,
  "screen.start.refused": "{count} refused",
  "screen.start.incidents": "Incidents",
  "screen.start.loading": "Loading the engines…",
  "screen.start.listFailed": "The engines couldn't be loaded",
  "screen.start.failed": "{engine} couldn't be read",
  "screen.start.engines.title": "Engines",
  "screen.start.runsWhere": "What runs where",
  "screen.start.runsWhereHint": "running instances per engine · all versions",
  "screen.start.runsWhereLoading": "Reading the processes of every engine…",
  "screen.start.boards": "Boards",
  "screen.start.boards.column.board": "Board",
  "screen.start.boards.column.engines": "Engines",
  "screen.start.boards.row": "Board {title}",
  "screen.start.boards.id": "board ID",
  "screen.start.boards.refused": ({ count }: Readonly<Record<string, unknown>>) =>
    `file refused: ${String(count)} ${String(count) === "1" ? "problem" : "problems"}`,
  "screen.start.boards.refusedHint":
    "Pulse shows no board for a refused file. The file's problems are in the log the server writes at startup, and whoever runs the server can fix the file.",

  "screen.search.title": "Find an instance",
  "screen.search.empty":
    "Type an instance's ID or its exact business key into the search field of the navigation.",
  "screen.search.loading": "Searching every engine for {text}…",
  "screen.search.listFailed": "The engines to search couldn't be loaded",
  "screen.search.found": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 instance found" : `${String(count)} instances found`,
  "screen.search.searched": ({ count }: Readonly<Record<string, unknown>>) =>
    String(count) === "1" ? "1 engine searched" : `${String(count)} engines searched`,
  "screen.search.exact": "exact search",
  "screen.search.failed": "{engine} couldn't be searched",
  "screen.search.tooLong": ({ most }: Readonly<Record<string, unknown>>) =>
    `An instance's ID or business key has at most ${String(most)} ${String(most) === "1" ? "character" : "characters"}. Shorten the text in the search field and search again.`,
  "screen.search.unsearched": "No engine could be searched",
  "screen.search.unsearchedHint":
    "Above, each engine says why it couldn't be searched and what you can do.",

  "screen.incidents.title": "Incidents",
  "screen.incidents.titleOn": "{engine} · Incidents",
  "screen.incidents.loading": "Reading the open incidents of every engine…",
  "screen.incidents.loadingOn": "Reading the open incidents of {engine}…",
  "screen.incidents.listFailed": "The engines couldn't be loaded",
  "screen.incidents.failed": "{engine} couldn't be read",
  "screen.incidents.unread": "No engine could be read",
  "screen.incidents.unreadHint":
    "Above, each engine says why it couldn't be read and what you can do.",
  "screen.incidents.filters": "Filter the incidents",
  "screen.incidents.engine": "Engine",
  "screen.incidents.allEngines": "All engines",
  "screen.incidents.allProcesses": "All processes",
  "screen.incidents.processOption": "{name} ({key})",
  "screen.incidents.processInTenant": "{process}, tenant {tenant}",
  "screen.incidents.process": "Process",
  "screen.incidents.allTypes": "All types",
  "screen.incidents.type": "Incident type",
  "screen.incidents.search": "Search causes",
  "screen.incidents.searchPlaceholder": "Search element, message, process",
  "screen.incidents.searchRows": "Search instance or incident ID",
  "screen.incidents.tooLong": ({ most }: Readonly<Record<string, unknown>>) =>
    `A search has at most ${String(most)} ${String(most) === "1" ? "character" : "characters"}. Shorten the text to search.`,
  "screen.incidents.element": "At",
  "screen.incidents.signature": "Message",
  "screen.incidents.before": "Raised before",
  "screen.incidents.clear": "Clear filters",
  "screen.incidents.legend.label": "What the counts mean",
  "screen.incidents.legend.scope": "Every count covers all versions.",
  "screen.incidents.legend.incidents":
    "Incidents: the open incidents, each counted once, at the process it was raised in, never at a caller that waits for it.",
  "screen.incidents.legend.atLeast":
    "≥ marks a lower bound: the engine's read stopped there, so there may be more.",
  "screen.incidents.legend.order":
    "What fails now comes first: by incidents in the last hour, then by count.",
  "screen.incidents.elsewhere": "Where else this message fails",
  "screen.incidents.viewProcess": "View process",
  "screen.incidents.more.failed": "More incidents couldn't be loaded",

  "tab.history": "History",
  "tab.incidents": "Incidents",
  "tab.waiting": "Waiting",
  "tab.variables": "Variables",

  "diagram.label": "Diagram of {process}",
  "diagram.loading": "Loading the diagram…",
  "diagram.none": "The engine has no diagram for this version.",
  "diagram.readFailed": "The diagram couldn't be loaded. Refresh to try again.",
  "diagram.drawFailed": "The diagram couldn't be drawn.",
  "diagram.callInstance": "Open the instance {id} that {element} called",
  "diagram.callVersion": "Open {process} v{version}, called at {element}",

  "caller.calledBy": "Called by {caller}",
  "caller.processUnread": "The caller's process couldn't be read",
  "caller.open": "Open caller",

  "incident.title": "Incident {incident}",
  "incident.open": "Open incident",
  "incident.sameCause": "All with this cause",
  "incident.missing.title": "Incident {incident} isn't open in this instance",
  "incident.missing.detail":
    "It may be resolved already. The instance shows the incidents it has now.",
  "incident.missing.show": "Show the instance",
  "incident.resolving": "Finding the instance of incident {incident}…",
  "incident.resolveFailed": "The instance of incident {incident} couldn't be loaded",
  "incident.textGone":
    "The engine has no text for this incident. It may be resolved already. Refresh the instance.",

  "copy.done": "Copied the {label}",
  "copy.failed": "Couldn't copy the {label}",
  "copy.failedHint": "Your browser didn't allow it. Select the text and copy it yourself.",

  "start.unknownEngine.title": "Engine {engine} isn't on this server",
  "start.unknownEngine.description":
    "Go to Pulse's start page, which shows this server's engines and boards.",

  "signedOut.denied.title": "Sign-in was refused",
  "signedOut.denied.description":
    "Your identity provider didn't let you sign in to Pulse. Ask your administrator for access, or sign in with another account.",
  "signedOut.expired.title": "Your sign-in took too long",
  "signedOut.expired.description": "The sign-in expired before it was finished. Sign in again.",
  "signedOut.failed.title": "Sign-in didn't work",
  "signedOut.failed.description": "Pulse couldn't finish your sign-in. Sign in again.",
  "signedOut.audience.title": "Your sign-in isn't valid for this server",
  "signedOut.audience.description":
    "Your identity provider issued a token that isn't meant for this Pulse server. Ask your administrator to add the server to the audience of the sign-in client.",
  "signedOut.signed_out.title": "You signed out",
  "signedOut.signed_out.description": "Sign in again to open Pulse.",
  "signedOut.signed_out_local.title": "You signed out of Pulse",
  "signedOut.signed_out_local.description":
    "Your sign-in at {provider} may go on. Sign out there too if others use this browser.",
  "signedOut.yourProvider": "your identity provider",
  "signedOut.unavailable.title": "The sign-in service doesn't answer",
  "signedOut.unavailable.description":
    "Pulse can't reach your identity provider. Try again in a moment.",

  "action.signIn": "Sign in",
  "action.signInAgain": "Sign in again",
  "action.tryAgain": "Try again",
} satisfies MessageCatalog
