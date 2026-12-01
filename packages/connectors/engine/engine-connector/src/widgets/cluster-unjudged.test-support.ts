import type { CockpitDashboardData, EngineHealthData } from "../view-models.js"

/**
 * The overview's two feeds of a Camunda 8 cluster that lists no process to the server (#767, slice
 * C2): none deployed, or a client without read rights, which gets empty lists, not an error. The
 * builders' answers over the kit's world that lists no process and no incident
 * (data/contract/cluster-overview.test.ts holds them to these), so the views' tests render what
 * the server sends: no verdict and every count null, never a 0, but the incidents outside any
 * process, which a cluster raises none of.
 */

export const UNJUDGED_HEALTH: Omit<EngineHealthData, "fetchedAt" | "statusRule"> = {
  status: null,
  summary: {
    totalIncidents: null,
    outsideAnyProcess: { count: 0, atLeast: false },
    lastHourIncidents: null,
    affectedActivities: null,
    affectedDefinitions: null,
    runningInstances: null,
    totalDefinitions: null,
    started24h: null,
    completed24h: null,
    historyRecorded: null,
  },
  clusters: [],
  engineId: "c8",
}

export const UNJUDGED_OVERVIEW: CockpitDashboardData = {
  summary: {
    totalDefinitions: null,
    totalRunningInstances: null,
    totalFailedJobs: null,
    totalIncidents: null,
  },
  definitions: [],
  engineId: "c8",
}
