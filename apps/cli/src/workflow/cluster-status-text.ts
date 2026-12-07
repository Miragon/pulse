/**
 * Table format of `pulse status` on a Camunda 8 cluster (cluster-status.ts), built from the helpers
 * of text.ts and the parts it shares with Camunda 7's (text-views.ts): the engine, the status as
 * exported, the findings, the processes and the incident groups, then the open user tasks and root
 * incidents. A lower bound reads `at least n`, a count the cluster could not give `unknown`, never
 * 0, and what only Camunda 7 reads is named on one line. Pure.
 */

import type { ClusterStatusView } from "./cluster-status.js"
import { formatElapsed, headerBlock, section, type SectionTable } from "./text.js"
import { findingLines, withTenant } from "./text-views.js"

/** Why a cluster's status is `null`: it lists no process to this client. */
const NO_STATUS = "unknown: the cluster lists no process to this client"
/** A cluster's searches lag behind it. */
const AS_EXPORTED = "as exported: a new incident may show on a later run only"

/** A count as a cluster gives it: `at least n` for a lower bound, `unknown` where it gave none. */
function counted(count: number | null, atLeast: boolean | undefined): string {
  if (count === null) return "unknown"
  return atLeast === true ? `at least ${count}` : String(count)
}

function clusterSections(view: ClusterStatusView): SectionTable[] {
  return [
    {
      title: "Definitions:",
      columns: withTenant(
        ["KEY", "LATEST", "INSTANCES", "INCIDENTS", "FAILED JOBS"],
        view.definitions,
      ),
      rows: view.definitions.map((definition) => ({
        KEY: definition.key,
        TENANT: definition.tenantId ?? "",
        LATEST: definition.latestVersion,
        INSTANCES: definition.instances,
        INCIDENTS: counted(definition.incidents, definition.incidentsAtLeast),
        "FAILED JOBS": counted(definition.failedJobs, definition.failedJobsAtLeast),
      })),
    },
    {
      title: "Incidents:",
      columns: withTenant(
        ["COUNT", "KEY", "ACTIVITY", "TYPE", "LAST", "ROOT CAUSE"],
        view.incidents,
      ),
      rows: view.incidents.map((group) => ({
        COUNT: group.count,
        KEY: group.processDefinitionKey,
        TENANT: group.tenantId ?? "",
        ACTIVITY: group.activityId,
        TYPE: group.type,
        LAST: group.lastAt,
        "ROOT CAUSE": group.rootCause ?? group.message,
      })),
    },
  ]
}

function countLines(view: ClusterStatusView): string[] {
  const { tasks } = view
  return headerBlock([
    ["Tasks", `${counted(tasks?.open ?? null, tasks?.openAtLeast)} open`],
    ["Incidents", `${counted(view.rootIncidentsTotal, view.rootIncidentsAtLeast)} root`],
    ["Unread", view.unread.join(", ")],
    ["Truncated", view.truncated?.join("; ")],
  ])
}

export function clusterStatusText(view: ClusterStatusView, maxWidth: number): string {
  const { engine } = view
  const header = headerBlock([
    ["Engine", `${engine.url} (version ${engine.version}, ${formatElapsed(engine.latencyMs)})`],
    ["Status", view.status ?? NO_STATUS],
    ["Read", AS_EXPORTED],
  ])
  const sections = clusterSections(view).flatMap((table) => section(table, maxWidth))
  const lines = [...header, ...findingLines(view), ...sections, "", ...countLines(view)]
  return `${lines.join("\n")}\n`
}
