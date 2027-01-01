/**
 * A cluster's status as the cluster's port gives it (src/engine-port/cluster-port.ts), for the
 * unit tests of `pulse status` on a cluster: the kit's world, two incident groups of two processes
 * and a third process without incidents, its open user tasks counted; each test changes what it
 * reads.
 */

import type {
  ClusterIncidentGroup,
  ClusterPort,
  ClusterStatusAsk,
  ClusterStatusData,
} from "../../src/engine-port/cluster-port.js"
import type { HttpRequest } from "../../src/http/types.js"

export function groupOf(
  n: number,
  shape: Partial<ClusterIncidentGroup> = {},
): ClusterIncidentGroup {
  return {
    processDefinitionKey: "pulse-order",
    activityId: `Activity_${String(n)}`,
    type: "JOB_NO_RETRIES",
    message: `java.lang.IllegalStateException: failed ${String(n)}\n\tat Worker.handle(Worker.java:42)`,
    count: 1,
    firstAt: "2026-12-07T20:04:09.970Z",
    lastAt: "2026-12-07T20:04:09.970Z",
    processInstanceIds: [String(2251799813685338 + n)],
    rootCause: `IllegalStateException: failed ${String(n)}`,
    ...shape,
  }
}

export const WORLD_STATUS: ClusterStatusData = {
  engine: { version: "8.10.9", latencyMs: 12 },
  status: "warning",
  findings: [
    {
      severity: "warning",
      code: "INCIDENTS",
      message:
        "1 JOB_NO_RETRIES incident at pulse-order/Activity_1: IllegalStateException: failed 1",
    },
  ],
  definitions: [
    {
      key: "pulse-order",
      name: "Order fulfillment",
      latestVersion: 2,
      versions: null,
      instances: 3,
      failedJobs: 1,
      incidents: 1,
    },
    {
      key: "pulse-label",
      latestVersion: 1,
      versions: null,
      instances: 1,
      failedJobs: 1,
      incidents: 1,
    },
  ],
  incidents: [groupOf(1), groupOf(2, { processDefinitionKey: "pulse-label" })],
  rootIncidentsTotal: 2,
  outsideAnyProcess: { count: 0, atLeast: false },
  incidentsTotal: null,
  propagated: null,
  externalTasks: null,
  jobs: null,
  tasks: { open: 2 },
  batches: null,
  unread: ["incidentsTotal", "propagated", "externalTasks", "jobs", "batches"],
}

/** A cluster's port that gives `status` and records what each status asked. */
export function clusterPortOf(status: ClusterStatusData = WORLD_STATUS) {
  const asked: ClusterStatusAsk[] = []
  const topology: HttpRequest = {
    method: "GET",
    url: "http://localhost:8080/v2/topology",
    intent: "read",
    headers: {},
  }
  const planned = [topology]
  const port: ClusterPort = {
    versionRequest: topology,
    version: () => Promise.resolve(status.engine.version),
    status: (ask) => {
      asked.push(ask)
      return Promise.resolve(status)
    },
    statusRequests: (ask) => {
      asked.push(ask)
      return Promise.resolve(planned)
    },
    isInstanceKey: () => true,
    inspect: (ask) => Promise.resolve({ kind: "instance-missing", id: String(ask.selection.id) }),
    inspectRequests: () => Promise.resolve(planned),
    exportLagMs: 10_000,
    watch: () => ({
      look: () => Promise.resolve({ settled: true, outcome: { kind: "selection-not-found" } }),
    }),
    watchRequests: () => Promise.resolve(planned),
  }
  return { port, asked }
}
