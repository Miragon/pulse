/**
 * A Camunda 8 cluster's instance and its history as the cockpit's view models hold them (#767,
 * slice C5), in the shape the cluster's mappers give (src/data/contract/cluster-instance.ts,
 * cluster-history.ts): DSP-3001 on the cluster `c8`, which waits at its call activity for the root
 * incident of the instance it called and at its own user task (named by its key, its creation and
 * its priority), a variable the cluster cut off, the incidents and the waits cut, and its
 * history's newest page of a path the cluster cut.
 */

import type { HistoryTimelineData, InstanceDetailData } from "../view-models.js"

/** The root incident in the instance it called, as Camunda 7's copy at the call activity. */
export const CALLED_INCIDENT: InstanceDetailData["incidents"][number] = {
  id: "2251799813685501",
  processInstanceId: "2251799813685300",
  businessKey: "DSP-3001",
  incidentType: "JOB_NO_RETRIES",
  incidentMessage: null,
  incidentTimestamp: "2026-11-30T08:00:02.000Z",
  activityId: "Activity_PrintShippingLabel",
  activityName: "Print shipping label",
  recovery: null,
  cockpitInstanceUrl: null,
  rootIncidentId: "2251799813685501",
  rootCause: {
    incidentId: "2251799813685501",
    message: "Cannot resolve identifier",
    activityId: "Activity_RenderLabel",
    activityName: null,
    processInstanceId: "2251799813685400",
  },
}

/** Its own incident at its own element. */
export const OWN_INCIDENT: InstanceDetailData["incidents"][number] = {
  ...CALLED_INCIDENT,
  id: "2251799813685502",
  incidentMessage: "Card declined",
  activityId: "Activity_Charge",
  activityName: "Charge card",
  rootIncidentId: undefined,
  rootCause: undefined,
}

export const CLUSTER_INSTANCE: InstanceDetailData = {
  instance: {
    id: "2251799813685300",
    definitionId: "2251799813685249",
    businessKey: "DSP-3001",
    suspended: false,
    ended: false,
  },
  processDefinitionName: "Dispatch order",
  definitionKey: "pulse-dispatch",
  definitionVersion: 3,
  activityTree: null,
  variables: {
    orderId: { value: "ORD-1001" },
    payload: { value: '{"lines":[{"sku":"A-1"', truncated: true },
  },
  variablesCut: true,
  callerInstanceId: null,
  startTime: "2026-11-30T08:00:00.000Z",
  incidents: [CALLED_INCIDENT, OWN_INCIDENT],
  incidentCount: 2,
  incidentCountAtLeast: true,
  diagramDefinitionId: null,
  diagramUnread: true,
  activeActivityIds: ["Activity_PrintShippingLabel", "Activity_Approve"],
  incidentActivityIds: ["Activity_PrintShippingLabel", "Activity_Charge"],
  openTasks: [
    {
      id: "2251799813685310",
      name: "Approve dispatch",
      assignee: null,
      created: "2026-11-30T08:00:03.000Z",
      due: null,
      priority: 50,
      processDefinitionId: "2251799813685249",
      processInstanceId: "2251799813685300",
      taskDefinitionKey: "Activity_Approve",
      description: null,
      formSchema: null,
    },
  ],
  openTaskCount: 1,
  openTaskCountAtLeast: true,
  waits: [
    {
      elementId: "Activity_RenderLabel",
      elementName: null,
      kind: "workerTask",
      since: "2026-11-30T08:00:01.000Z",
      dueAt: null,
      assignee: null,
      detail: "render-label",
      retriesLeft: 0,
      calledInstanceId: "2251799813685400",
    },
    {
      elementId: "Activity_Approve",
      elementName: "Approve dispatch",
      kind: "userTask",
      since: "2026-11-30T08:00:03.000Z",
      dueAt: null,
      assignee: null,
      detail: null,
      retriesLeft: null,
      calledInstanceId: null,
      taskId: "2251799813685310",
      priority: 50,
    },
  ],
  fetchedAt: "2026-11-30T12:00:00.000Z",
  engineId: "c8",
}

/** The newest 100 of a path the cluster cut, `count` steps in all at least. */
export function clusterHistory(count = 10_000): HistoryTimelineData {
  return {
    processInstance: {
      id: "2251799813685300",
      businessKey: "DSP-3001",
      processDefinitionKey: "pulse-dispatch",
      processDefinitionName: "Dispatch order",
      startTime: "2026-11-30T08:00:00.000Z",
      endTime: null,
      durationInMillis: null,
      state: "ACTIVE",
    },
    activities: Array.from({ length: 100 }, (_, index) => ({
      id: null,
      activityId: `Step_${String(index)}`,
      activityName: index === 99 ? "Print shipping label" : null,
      activityType: null,
      startTime: new Date(Date.UTC(2026, 10, 30, 8) + index * 1000).toISOString(),
      endTime:
        index === 99
          ? null
          : new Date(Date.UTC(2026, 10, 30, 8) + index * 1000 + 500).toISOString(),
      durationInMillis: index === 99 ? null : 500,
      assignee: null,
      taskId: null,
      canceled: false,
    })),
    totalActivities: count,
    totalActivitiesAtLeast: true,
    newestSteps: true,
    incidentActivityIds: ["Step_99"],
    fetchedAt: "2026-11-30T12:00:00.000Z",
    engineId: "c8",
  }
}
