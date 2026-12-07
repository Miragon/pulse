/**
 * The table format of `pulse status` on a cluster: the cluster as exported, its processes and
 * incident groups, a lower bound as `at least n` and a count the cluster could not give as
 * `unknown`, never 0, the tenant column only where a row names one, and no status where the
 * cluster lists no process.
 */

import { describe, expect, it } from "vitest"
import { groupOf, WORLD_STATUS } from "../../test/support/cluster-status.js"
import type { ClusterIncidentGroup } from "../engine-port/cluster-port.js"
import type { ClusterStatusView } from "./cluster-status.js"
import { clusterStatusText } from "./cluster-status-text.js"

/** A group whose message names no root cause apart from itself. */
function withoutRootCause(group: ClusterIncidentGroup): ClusterIncidentGroup {
  return Object.fromEntries(
    Object.entries(group).filter(([key]) => key !== "rootCause"),
  ) as unknown as ClusterIncidentGroup
}

const VIEW: ClusterStatusView = {
  ...WORLD_STATUS,
  engine: { url: "http://localhost:8080/v2", version: "8.10.9", latencyMs: 12 },
}

describe("pulse status on a cluster as a table", () => {
  it("prints the cluster, its findings, processes, incident groups and counts", () => {
    expect(clusterStatusText(VIEW, 120).split("\n")).toEqual([
      "Engine  http://localhost:8080/v2 (version 8.10.9, 12ms)",
      "Status  warning",
      "Read    as exported: a new incident may show on a later run only",
      "",
      "Findings:",
      "  warning  1 JOB_NO_RETRIES incident at pulse-order/Activity_1: IllegalStateException: failed 1",
      "",
      "Definitions:",
      "KEY          LATEST  INSTANCES  INCIDENTS  FAILED JOBS",
      "pulse-order  2       3          1          1",
      "pulse-label  1       1          1          1",
      "",
      "Incidents:",
      "COUNT  KEY          ACTIVITY    TYPE            LAST                      ROOT CAUSE",
      "1      pulse-order  Activity_1  JOB_NO_RETRIES  2026-12-07T20:04:09.970Z  IllegalStateException: failed 1",
      "1      pulse-label  Activity_2  JOB_NO_RETRIES  2026-12-07T20:04:09.970Z  IllegalStateException: failed 2",
      "",
      "Tasks      2 open",
      "Incidents  2 root",
      "Unread     incidentsTotal, propagated, externalTasks, jobs, batches",
      "",
    ])
  })

  it("says a lower bound and an unknown count as such, and the cut", () => {
    const view: ClusterStatusView = {
      ...VIEW,
      definitions: [
        {
          key: "pulse-order",
          tenantId: "north",
          latestVersion: 2,
          versions: null,
          instances: 10_000,
          failedJobs: null,
          incidents: 10_000,
          incidentsAtLeast: true,
        },
        {
          key: "pulse-label",
          latestVersion: 1,
          versions: null,
          instances: 1,
          failedJobs: 10_000,
          failedJobsAtLeast: true,
          incidents: 1,
        },
      ],
      incidents: [withoutRootCause(groupOf(1, { tenantId: "north", message: "boom" }))],
      rootIncidentsTotal: 10_001,
      rootIncidentsAtLeast: true,
      tasks: { open: 10_000, openAtLeast: true },
      truncated: ["incidents: 1000 of at least 10001 loaded"],
    }

    const lines = clusterStatusText(view, 120).split("\n")

    expect(lines).toContain("KEY          TENANT  LATEST  INSTANCES  INCIDENTS       FAILED JOBS")
    expect(lines).toContain("pulse-order  north   2       10000      at least 10000  unknown")
    expect(lines).toContain(
      "pulse-label          1       1          1               at least 10000",
    )
    expect(lines.find((line) => line.startsWith("COUNT"))).toContain("TENANT")
    expect(lines.find((line) => line.startsWith("1 "))).toMatch(/north .* boom$/)
    expect(lines.slice(-5)).toEqual([
      "Tasks      at least 10000 open",
      "Incidents  at least 10001 root",
      "Unread     incidentsTotal, propagated, externalTasks, jobs, batches",
      "Truncated  incidents: 1000 of at least 10001 loaded",
      "",
    ])
  })

  it("says why there is no status, and the counts it could not read as unknown", () => {
    const view: ClusterStatusView = {
      ...VIEW,
      status: null,
      findings: [],
      definitions: [],
      incidents: [],
      rootIncidentsTotal: null,
      tasks: null,
      unread: ["rootIncidentsTotal", "tasks", "jobs"],
    }

    expect(clusterStatusText(view, 120).split("\n")).toEqual([
      "Engine  http://localhost:8080/v2 (version 8.10.9, 12ms)",
      "Status  unknown: the cluster lists no process to this client",
      "Read    as exported: a new incident may show on a later run only",
      "",
      "Tasks      unknown open",
      "Incidents  unknown root",
      "Unread     rootIncidentsTotal, tasks, jobs",
      "",
    ])
  })
})
