/**
 * The ticket draft of engine_format_incident_issue, from neutral input each dialect's branch maps
 * its reads onto (#841 M4): Camunda 7's from its REST answers (tools/incident-issue.ts), a
 * cluster's through the engine contract (data/contract/cluster-incident-issue.ts). Tracker-agnostic
 * and filed nowhere: where it goes, if anywhere, is the user's decision. A value the dialect gave
 * none for reads "unknown", or "—" where none is a value of its own (no tenant, no business key).
 */

import { boundFailureText, condenseStacktrace } from "./failure-text.js"

/** Tracker-agnostic draft; where it goes, if anywhere, is the user's decision. */
export interface IncidentIssuePayload {
  title: string
  body: string
  labels: string[]
  suggestedRepository: string | null
  /** Leaves out the engine's web app link and is capped at GitHub's ~8KB URL limit. */
  prefilledUrl: string | null
  nextStep: string
}

/** The incident a draft names, each value as its engine gave it, none where it gave none. */
interface DraftedIncident {
  readonly id?: string | null
  readonly type?: string | null
  /** The element it was raised at. */
  readonly elementId?: string | null
  readonly message?: string | null
  /** The version's id: Camunda 7's engine id, a cluster's numeric key. */
  readonly definitionId?: string | null
  readonly instanceId?: string | null
  readonly tenantId?: string | null
  readonly createdAt?: string | null
  readonly rootCauseIncidentId?: string | null
}

/** The engine's own web app the draft links: its name (its section's heading) and the link. */
interface DraftedWebApp {
  readonly name: string
  readonly url: string
}

export interface IncidentIssueInput {
  readonly incident: DraftedIncident
  /** The process's key: Camunda 7's definition key, a cluster's BPMN process ID. */
  readonly definitionKey?: string | null
  /**
   * The business key of the incident's instance, on both dialects (#941): no row where the
   * incident has no instance, "unknown" for null, `NO_VALUE` where the instance holds none.
   */
  readonly businessKey?: string | null
  readonly stacktrace?: string | null
  /** Said in the draft instead of "none available". */
  readonly stacktraceError?: string | null
  /** The engine's web app; none where no link is known, and never in the prefilled URL. */
  readonly webApp?: DraftedWebApp | null
  /** The engine's product, the Process Engine section. */
  readonly engineName: string
  readonly repository: string | null
}

/** A table cell of a value that is none on its own: no tenant, no business key. */
export const NO_VALUE = "—"

const UNKNOWN = "unknown"
const ISSUE_LABELS = ["bug", "incident"]

interface IssueBodyContext {
  incidentType: string
  definitionKey: string
  condensedStack: string | null
  stacktraceError: string | null
  webApp: DraftedWebApp | null
}

export function buildIncidentIssuePayload(input: IncidentIssueInput): IncidentIssuePayload {
  const { incident, stacktrace, stacktraceError, repository } = input
  const incidentType = incident.type ?? UNKNOWN
  const definitionKey = input.definitionKey ?? "unknown-process"
  const title = `[Bug]: Engine incident (${incidentType}) in ${definitionKey}`
  const condensedStack = stacktrace ? boundFailureText(condenseStacktrace(stacktrace)) : null

  const context: IssueBodyContext = {
    incidentType,
    definitionKey,
    condensedStack,
    stacktraceError: stacktraceError ?? null,
    webApp: input.webApp ?? null,
  }
  const body = buildIssueBody(input, context)

  // The URL leaves the network: no internal host in it, whatever the repository.
  const prefilledUrl = repository
    ? buildPrefilledIssueUrl(
        repository,
        title,
        buildIssueBody(input, { ...context, webApp: null }),
        ISSUE_LABELS,
      )
    : null

  return {
    title,
    body,
    labels: ISSUE_LABELS,
    suggestedRepository: repository,
    prefilledUrl,
    nextStep: repository
      ? `Present this draft to the user in the chat (title, full body, labels) for review and reuse. Do NOT file it anywhere on your own; the user decides where it goes. If they ask to file it, use whatever issue-tracker capability is available; for GitHub, repository "${repository}" is preconfigured and prefilledUrl offers one-click submission without any integration.`
      : "Present this draft to the user in the chat (title, full body, labels) for review and reuse. Do NOT file it anywhere on your own; the user decides where it goes (their issue tracker, e-mail, or nowhere). Only file it if the user explicitly asks, using whatever issue-tracker capability is available.",
  }
}

function stacktraceSection({ condensedStack, stacktraceError }: IssueBodyContext): string {
  if (condensedStack) {
    return `Stacktrace (condensed — framework/JDK frames removed):\n\n${codeFence(condensedStack)}`
  }
  return stacktraceError
    ? `_Stacktrace could not be loaded:_ ${codeSpan(stacktraceError)}`
    : "_No stacktrace available._"
}

function engineContextTable(input: IncidentIssueInput, context: IssueBodyContext): string[] {
  const { incident, businessKey } = input
  const rows: Array<[string, string]> = [
    ["Incident ID", incident.id ?? UNKNOWN],
    ["Incident type", context.incidentType],
    ["Activity ID", incident.elementId ?? UNKNOWN],
    ["Process definition key", context.definitionKey],
    ["Process definition ID", incident.definitionId ?? UNKNOWN],
    ["Process instance ID", incident.instanceId ?? UNKNOWN],
    ...(businessKey === undefined
      ? []
      : [["Business key", businessKey ?? UNKNOWN] as [string, string]]),
    ["Tenant", incident.tenantId ?? NO_VALUE],
    ["Timestamp", incident.createdAt ?? UNKNOWN],
    ["Root cause incident ID", incident.rootCauseIncidentId ?? NO_VALUE],
  ]
  return [
    "| Field | Value |",
    "| --- | --- |",
    ...rows.map(([field, value]) => `| ${field} | ${codeSpan(value, { inTable: true })} |`),
  ]
}

function buildIssueBody(input: IncidentIssueInput, context: IssueBodyContext): string {
  const { incident, engineName } = input
  const { incidentType, definitionKey, webApp } = context
  return [
    "### Description",
    "",
    `Engine incident ${codeSpan(incidentType)} was raised on activity ${codeSpan(
      incident.elementId ?? UNKNOWN,
    )} of process ${codeSpan(definitionKey)}.`,
    "",
    incident.message
      ? `Engine message:\n\n${codeFence(incident.message)}`
      : "_No incident message reported by the engine._",
    "",
    "### Steps to Reproduce",
    "",
    "1. Start an instance of the affected process definition (see below).",
    "2. Reach the failed activity with the same input variables that produced this incident.",
    "3. Observe the incident in the engine.",
    "",
    "### Expected Behaviour",
    "",
    "The activity completes without raising an incident.",
    "",
    "### Actual Behaviour",
    "",
    `An incident of type ${codeSpan(incidentType)} is raised.`,
    "",
    stacktraceSection(context),
    "",
    "### Engine context",
    "",
    ...engineContextTable(input, context),
    "",
    "### Affected Module",
    "",
    "engine",
    "",
    "### Process Engine",
    "",
    engineName,
    "",
    webApp ? `### ${webApp.name}\n\n${webApp.url}\n` : "",
    "_Drafted via the `engine_format_incident_issue` MCP tool._",
  ]
    .filter((line) => line !== "")
    .join("\n")
}

/** GitHub caps the URL at ~8KB; beyond that the body is truncated with a notice (it stays in the result). */
const GITHUB_URL_BUDGET = 7500
function buildPrefilledIssueUrl(
  repository: string,
  title: string,
  body: string,
  labels: string[],
): string {
  const base = `https://github.com/${repository}/issues/new`
  const labelsParam = labels.join(",")
  const fixedOverhead =
    base.length +
    "?title=".length +
    encodeURIComponent(title).length +
    "&labels=".length +
    encodeURIComponent(labelsParam).length +
    "&body=".length
  const bodyBudget = GITHUB_URL_BUDGET - fixedOverhead
  let bodyForUrl = body
  if (encodeURIComponent(bodyForUrl).length > bodyBudget) {
    const truncationNotice = "\n\n_…body truncated for URL length; full body in the tool result._"
    while (
      encodeURIComponent(bodyForUrl + truncationNotice).length > bodyBudget &&
      bodyForUrl.length > 0
    ) {
      bodyForUrl = bodyForUrl.slice(0, -200)
    }
    bodyForUrl = bodyForUrl + truncationNotice
  }
  const params = new URLSearchParams({ title, body: bodyForUrl, labels: labelsParam })
  return `${base}?${params.toString()}`
}

/** Engine text is untrusted: a plain ``` inside would close the block and render the rest as markdown. */
function codeFence(text: string): string {
  const fence = "`".repeat(Math.max(3, longestBacktickRun(text) + 1))
  return `${fence}\n${text}\n${fence}`
}

function longestBacktickRun(text: string): number {
  let longest = 0
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length)
  return longest
}

/**
 * Engine values are untrusted: a backtick inside would close the span and render the rest as
 * markdown. GFM splits table cells on `|` even inside a span, and on a pipe behind an EVEN
 * backslash run, so such a run is doubled before the pipe's escape. Edge backticks get a
 * space pad, which CommonMark strips.
 */
function codeSpan(value: string, { inTable = false }: { inTable?: boolean } = {}): string {
  const oneLine = value.replace(/\r\n?|\n/g, " ")
  const text = inTable
    ? oneLine.replace(/(\\*)\|/g, (_pipe, run: string) => `${run}${run}\\|`)
    : oneLine
  const delimiter = "`".repeat(longestBacktickRun(text) + 1)
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : ""
  return `${delimiter}${pad}${text}${pad}${delimiter}`
}
