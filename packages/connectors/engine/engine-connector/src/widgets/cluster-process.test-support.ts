import type { ProcessIncidentsData } from "../view-models.js"

/**
 * The process feed of a Camunda 8 cluster (#767, slice C4), as data/contract/cluster-process.ts
 * answers it: its running instances and diagram the process screen's, its open incidents a lower
 * bound (the cluster's scan held more than its list counted), its counts per element
 * `engine_activity_counts`' with a container the cluster left undivided and each element's jobs
 * without retries (#841 J6) and open user tasks (U3), the undivided one's jobs a lower bound, the
 * process's jobs without retries
 * null as where their count failed, and null what a cluster does not hold (the incidents per
 * activity, the affected activities beside an undivided container), so the views' tests render
 * what the server sends.
 */
export const CLUSTER_PROCESS: ProcessIncidentsData = {
  processDefinitionKey: "order",
  processDefinitionName: "Order fulfillment",
  diagramVersion: 2,
  diagramDefinitionId: "2251799813685326",
  cockpitUrl: null,
  runningInstances: 3,
  incidentCount: 3,
  incidentCountAtLeast: true,
  failedJobs: null,
  totalActivityCount: 6,
  affectedDiagramActivityCount: null,
  affectedActivityCount: null,
  latestIncident: "2026-11-30T12:00:00.000Z",
  activities: null,
  elements: {
    definitionId: "2251799813685326",
    version: 2,
    versionsCounted: 2,
    decorations: [
      {
        elementId: "Activity_ChargePayment",
        counts: [{ kind: "incidents", count: 1, scope: "withIncident" }],
        incident: true,
      },
      {
        elementId: "Activity_ReviewOrder",
        counts: [{ kind: "running", count: 2, scope: "running" }],
        incident: false,
      },
      {
        elementId: "Activity_Ship",
        counts: [
          {
            kind: "incidentsInCalledInstances",
            count: 2,
            scope: "withIncident",
            undivided: true,
          },
          { kind: "running", count: 1, scope: "running", atLeast: true },
        ],
        incident: false,
      },
    ],
    activities: [
      {
        activityId: "Activity_ReviewOrder",
        activityName: "Review order",
        inDiagram: true,
        running: 2,
        incidents: 0,
        incidentsInCalledInstances: 0,
        failedJobs: 0,
        openTasks: 2,
      },
      {
        activityId: "Activity_Ship",
        activityName: "Ship order",
        inDiagram: true,
        running: 1,
        incidents: 2,
        incidentsInCalledInstances: null,
        failedJobs: 1,
        failedJobsAtLeast: true,
        openTasks: 0,
        undivided: true,
      },
      {
        activityId: "Activity_ChargePayment",
        activityName: "Charge payment",
        inDiagram: true,
        running: 0,
        incidents: 1,
        incidentsInCalledInstances: 0,
        failedJobs: 1,
        openTasks: 0,
      },
    ],
  },
  siblingsWithIncidents: null,
  fetchedAt: "2026-11-30T12:00:05.000Z",
  engineVendor: "Camunda 8",
  engineId: "orders-c8",
}
