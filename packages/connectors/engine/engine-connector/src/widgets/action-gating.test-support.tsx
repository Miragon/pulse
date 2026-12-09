import { createElement, type ComponentType, type ReactElement } from "react"

import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { IncidentInstance, InstanceDetailData, JobPanelData } from "../view-models.js"
import type { GatingSite } from "./action-gating.sites.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { VariablesTable } from "./instance-sections.js"
import { JobPanelWidget } from "./job-panel.js"
import { IncidentTable } from "./process-incidents/incident-table.js"
import { useIncidentRecovery } from "./process-incidents/use-incident-recovery.js"
import { TestViewHost, type QueryClient } from "@miragon/pulse-widget-shell/widgets"

/**
 * `client` is the test's, so it can wait for the gate feed to settle; `readOnlyEngines` the
 * engines the feed names read-only (every site writes to "prod"); `writes` false renders the site
 * as a page outside a chat shows it, a host that writes nothing (`useHostWrites`).
 */
type Renderer = (
  allowedActions: readonly string[],
  client: QueryClient,
  readOnlyEngines?: readonly string[],
  writes?: boolean,
) => ReactElement

function host(
  widget: ComponentType<Record<string, unknown>>,
  [allowedActions, client, readOnlyEngines = [], writes = true]: Parameters<Renderer>,
  data?: unknown,
): ReactElement {
  return (
    <TestViewHost
      tools={{
        [ENGINE_WIDGET_ACTIONS_DATA]: {
          allowedActions: [...allowedActions],
          readOnlyEngines: [...readOnlyEngines],
        },
      }}
      client={client}
      writes={writes}
    >
      {createElement(widget, data === undefined ? {} : { data })}
    </TestViewHost>
  )
}

const INSTANCE: InstanceDetailData = {
  instance: {
    id: "pi-1",
    definitionId: "invoice:1:abc",
    businessKey: "INV-7",
    suspended: false,
    ended: false,
  },
  processDefinitionName: null,
  definitionKey: "invoice",
  callerInstanceId: null,
  startTime: null,
  activityTree: null,
  variables: {},
  incidents: [],
  incidentCount: 0,
  diagramDefinitionId: null,
  activeActivityIds: ["review"],
  incidentActivityIds: [],
  openTasks: [
    {
      id: "review",
      name: "Review invoice",
      assignee: null,
      created: "2026-10-10T08:00:00.000+0000",
      due: null,
      priority: 50,
      processDefinitionId: "invoice:1:abc",
      processInstanceId: "pi-1",
      taskDefinitionKey: "review",
      description: null,
      formSchema: { taskId: "review", fields: [] },
    },
  ],
  openTaskCount: 1,
  engineId: "prod",
}

const JOBS: JobPanelData = {
  totalCount: 1,
  allCount: 1,
  failedCount: 1,
  fetchedAt: "2026-10-26T08:00:00.000Z",
  jobs: [
    {
      id: "job-1",
      processInstanceId: "pi-1",
      processDefinitionKey: "invoice",
      processDefinitionId: "invoice:1:abc",
      processDefinitionName: null,
      activityId: "chargeCard",
      activityName: null,
      retries: 0,
      exceptionMessage: "Card declined",
      dueDate: null,
      suspended: false,
      priority: 0,
      createTime: "2026-06-11T08:00:00.000Z",
    },
  ],
  filters: {},
  engineId: "prod",
}

/** One incident row whose remedy is `recovery`. */
function incidentRows(incidentType: string, recovery: IncidentInstance["recovery"]) {
  const rows: IncidentInstance[] = [
    {
      id: "inc-1",
      processInstanceId: "pi-1",
      incidentType,
      incidentMessage: "boom",
      incidentTimestamp: "2026-10-10T08:00:00.000+0000",
      activityId: "charge",
      activityName: null,
      cockpitInstanceUrl: null,
      businessKey: null,
      recovery,
    },
  ]
  const Rows: ComponentType<Record<string, unknown>> = () => {
    const recoveryState = useIncidentRecovery("prod", { resetOn: rows })
    return <IncidentTable incidents={rows} recovery={recoveryState} onAnalyze={() => {}} />
  }
  return Rows
}

/** The instance and jobs routes on the fixtures' engine. */
const Instance: ComponentType<Record<string, unknown>> = ({ data }) => (
  <InstanceDetailWidget data={data as InstanceDetailData} processInstanceId="pi-1" engine="prod" />
)
const Jobs: ComponentType<Record<string, unknown>> = ({ data }) => (
  <JobPanelWidget data={data as JobPanelData} engine="prod" />
)
const Variables: ComponentType<Record<string, unknown>> = () => (
  <VariablesTable
    variables={{ amount: { value: 42, type: "Integer" } }}
    instanceId="pi-1"
    engine="prod"
  />
)
/** A cluster's instance (#842 S8): its cancel is the contract's. */
const ClusterInstance: ComponentType<Record<string, unknown>> = ({ data }) => (
  <InstanceDetailWidget
    data={data as InstanceDetailData}
    processInstanceId="pi-1"
    engine="prod"
    dialect="c8"
  />
)
/** A cluster's instance (#842 S9): its variables take no type, and the contract's change. */
const ClusterVariables: ComponentType<Record<string, unknown>> = () => (
  <VariablesTable
    variables={{ amount: { value: 42 } }}
    instanceId="pi-1"
    engine="prod"
    dialect="c8"
  />
)

/** Render-level half of the write guard (#341): keyed exhaustively, so a site without a surface does not compile. */
export const GATING_RENDERERS: Record<GatingSite, Renderer> = {
  "job-panel.tsx#engine_set_job_retries": (...gate) => host(Jobs, gate, JOBS),
  "instance-sections.tsx#engine_set_process_instance_variable": (...gate) => host(Variables, gate),
  "cluster-variables.ts#engine_change_variable": (...gate) => host(ClusterVariables, gate),
  "instance-detail/open-tasks.tsx#engine_complete_task": (...gate) =>
    host(Instance, gate, INSTANCE),
  "instance-detail/use-instance-actions.ts#engine_set_process_instance_suspension": (...gate) =>
    host(Instance, gate, INSTANCE),
  "instance-detail/use-instance-cancel.ts#engine_delete_process_instance": (...gate) =>
    host(Instance, gate, INSTANCE),
  "instance-detail/use-instance-cancel.ts#engine_cancel_process_instance": (...gate) =>
    host(ClusterInstance, gate, INSTANCE),
  "process-incidents/use-incident-recovery.ts#engine_resolve_incident": (...gate) =>
    host(incidentRows("invoiceMismatch", { action: "resolve" }), gate),
  "process-incidents/use-incident-recovery.ts#engine_set_job_retries": (...gate) =>
    host(incidentRows("failedJob", { action: "retry-job", jobId: "job-1" }), gate),
  "process-incidents/use-incident-recovery.ts#engine_set_external_task_retries": (...gate) =>
    host(
      incidentRows("failedExternalTask", {
        action: "retry-external-task",
        externalTaskId: "ext-1",
      }),
      gate,
    ),
  "process-incidents/use-incident-recovery.ts#engine_retry_incident": (...gate) =>
    host(incidentRows("JOB_NO_RETRIES", { action: "retry-incident" }), gate),
}
