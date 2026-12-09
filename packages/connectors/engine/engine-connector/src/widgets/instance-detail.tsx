import type { Count } from "@miragon/pulse-ui"
import { useDetailView } from "@miragon/pulse-widget-shell/widgets"

import type { EngineDialect, InstanceDetailData } from "../view-models.js"
import { ENGINE_INSTANCE_DETAIL_DATA } from "../tool-names.js"
import { pagesHistory, routeServes } from "../view-models.dialects.js"
import { DetailPage, type DetailPageTab } from "./detail-page.js"
import { InstanceActionDialogs } from "./instance-detail/dialogs.js"
import { InstanceDiagramSection } from "./instance-detail/diagram.js"
import { InstanceHeader, instanceStatus } from "./instance-detail/header.js"
import { HistoryTab } from "./instance-detail/history-tab.js"
import { holdsFocus, IncidentsTab } from "./instance-detail/incidents-tab.js"
import { InstanceModelContext } from "./instance-detail/model-context.js"
import { isUnknownInstance, UnknownInstanceState } from "./instance-detail/unknown-instance.js"
import { useNav } from "./navigation.js"
import { OpenTasksTab, useOpenTasks } from "./instance-detail/open-tasks.js"
import { type InstanceActions, useInstanceActions } from "./instance-detail/use-instance-actions.js"
import { VariablesTab } from "./instance-detail/variables-tab.js"
import { type T, useT } from "../messages/use-t.js"

export type { InstanceDetailData }

/** The instance's view data through the route's engine, its writes and its open tasks. */
function useInstanceDetail({
  data: initialData = null,
  processInstanceId,
  engine,
  title,
  dialect,
}: Parameters<typeof InstanceDetailWidget>[0]) {
  const t = useT()
  // The route's engine: a refetch never reads the default engine.
  const view = useDetailView<InstanceDetailData>({
    initialData,
    key: ["engine:instance-detail", engine, processInstanceId],
    args: { processInstanceId, engine },
    ready: true,
    tool: ENGINE_INSTANCE_DETAIL_DATA,
    loadingText: t("instanceDetail.loading"),
    emptyText: t("instanceDetail.noData"),
    retryText: t("viewState.retry"),
    title,
    // An instance the cluster does not know: the route's one state at once, never a retry.
    isRefusal: isUnknownInstance,
  })
  const actions = useInstanceActions({
    engine,
    data: view.data,
    unconfirmed: view.refreshError !== null,
    dialect,
  })
  const tasks = useOpenTasks(view.data?.openTasks, actions.canCompleteTasks, engine)
  return { ...view, actions, tasks }
}

/** The loaded instance and what the view does with it. */
interface InstanceParts {
  data: InstanceDetailData
  actions: InstanceActions
  tasks: ReturnType<typeof useOpenTasks>
}

/** A count a cluster may have cut (`atLeast`) as the tab shows it: a lower bound then. */
const countOf = (count: number, atLeast: true | undefined): Count =>
  atLeast === true ? { atLeast: count } : count

/** Its variables' count; unknown where an ended instance's history holds none (below level audit). */
function variablesCountOf({ variables, variablesCut, variablesFromHistory }: InstanceDetailData) {
  const count = Object.keys(variables).length
  return count === 0 && variablesFromHistory ? null : countOf(count, variablesCut)
}

/** The lists are capped: exact engine totals minus what this view resolved, never a list length. */
function instanceCounts({ data, actions, tasks }: InstanceParts) {
  const activeIncidents = data.incidents.filter((i) => !actions.recovery.isDone(i)).length
  return {
    activeIncidents,
    openIncidentCount: data.incidentCount - (data.incidents.length - activeIncidents),
    openTaskCount: data.openTaskCount - (data.openTasks.length - tasks.visibleTasks.length),
  }
}

type InstanceCounts = ReturnType<typeof instanceCounts>

/** How the view reads the engine's dialect: where an incident row and its history lead. */
interface DialectReads {
  /** A row opens its incident: the cockpit's incident view reads the engine. */
  opensIncidents: boolean
  /** Its history pages the history query (Camunda 7's), else a cluster's newest steps. */
  pagesHistory: boolean
  /** The root incident in focus, a board's drill names it: the incidents first, that one first. */
  focus?: string
  /** Where its variables' edit writes: a cluster's by the contract's variable change (#842 S9). */
  dialect?: EngineDialect | undefined
}

/** The instance's tabs: its open tasks, its incidents, its variables and its history. */
function instanceTabs(
  t: T,
  { data, actions, tasks }: InstanceParts,
  counts: InstanceCounts,
  reads: DialectReads,
) {
  const { instance, variables } = data
  const { engineId } = actions
  const tabs: DetailPageTab[] = [
    {
      id: "tasks",
      label: t("instanceDetail.tabTasks"),
      count: countOf(counts.openTaskCount, data.openTaskCountAtLeast),
      // In-progress task-form input must survive a tab switch.
      keepMounted: true,
      content: <OpenTasksTab openTasks={data.openTasks} engineId={engineId} {...tasks} />,
    },
    {
      id: "incidents",
      label: t("instanceDetail.tabIncidents"),
      count: countOf(counts.openIncidentCount, data.incidentCountAtLeast),
      content: (
        <IncidentsTab
          incidents={data.incidents}
          recovery={actions.recovery}
          engine={engineId}
          focus={reads.focus}
          opens={reads.opensIncidents}
        />
      ),
    },
    {
      id: "variables",
      label: t("instanceDetail.tabVariables"),
      count: variablesCountOf(data),
      // An open variable-edit row must survive a tab switch.
      keepMounted: true,
      content: (
        <VariablesTab
          variables={variables}
          instanceId={instance.id}
          definitionId={instance.definitionId}
          engineId={engineId}
          readOnly={!actions.isActionable}
          ended={instance.ended}
          fromHistory={data.variablesFromHistory === true}
          dialect={reads.dialect}
          businessKey={instance.businessKey}
        />
      ),
    },
    historyTab(t, data, engineId, reads.pagesHistory),
  ]
  return tabs
}

/** The instance's history tab, which reads its steps when it first opens. */
function historyTab(
  t: T,
  data: InstanceDetailData,
  engineId: string,
  pages: boolean,
): DetailPageTab {
  const { instance } = data
  return {
    id: "history",
    label: t("instanceDetail.tabHistory"),
    content: (
      <HistoryTab
        instanceId={instance.id}
        definitionId={instance.definitionId}
        definitionKey={data.definitionKey}
        engineId={engineId}
        incidentActivityIds={data.incidentActivityIds}
        pages={pages}
      />
    ),
  }
}

/**
 * The instance's bar: its state and open incidents, the way to its caller and its process, and its
 * writes.
 */
function InstanceBar({
  data,
  actions,
  openIncidentCount,
  dialect,
}: Omit<InstanceParts, "tasks"> & {
  openIncidentCount: number
  dialect?: EngineDialect | undefined
}) {
  const t = useT()
  const go = useNav()
  const { instance } = data
  const { cancelled, isSuspended } = actions
  const callerId = data.callerInstanceId
  const processKey = data.definitionKey
  return (
    <InstanceHeader
      instance={instance}
      processName={data.processDefinitionName}
      status={instanceStatus(t, { cancelled, ended: instance.ended, isSuspended })}
      openIncidentCount={openIncidentCount}
      openIncidentCountAtLeast={data.incidentCountAtLeast === true}
      startTime={data.startTime}
      definitionVersion={data.definitionVersion}
      fetchedAt={data.fetchedAt}
      callerInstanceId={callerId}
      engineId={actions.engineId}
      dialect={dialect}
      incidentTypes={data.incidents.map(({ incidentType }) => incidentType)}
      activeActivityIds={data.activeActivityIds}
      incidentActivityIds={data.incidentActivityIds}
      isSuspended={isSuspended}
      isActionable={actions.isActionable}
      isMutatingInstance={actions.isMutatingInstance}
      onOpenCaller={
        callerId ? () => go({ type: "instance-detail", processInstanceId: callerId }) : undefined
      }
      onOpenProcess={
        processKey
          ? () =>
              go({
                type: "process-detail",
                processDefinitionKey: processKey,
                ...(data.tenantId === undefined ? {} : { tenantId: data.tenantId }),
                label: data.processDefinitionName ?? undefined,
              })
          : undefined
      }
      onRequestSuspendToggle={actions.canSuspend ? actions.requestSuspendToggle : undefined}
      onRequestCancel={actions.canCancel ? actions.requestCancel : undefined}
    />
  )
}

/** The tab it opens on: the incident in focus's, else open tasks, open incidents, its variables. */
function defaultTabOf(parts: InstanceParts, counts: InstanceCounts, focus: string | undefined) {
  if (holdsFocus(parts.data.incidents, focus)) return "incidents"
  if (parts.tasks.visibleTasks.length > 0) return "tasks"
  return counts.activeIncidents > 0 ? "incidents" : "variables"
}

export function InstanceDetailWidget(props: {
  data?: InstanceDetailData | null
  processInstanceId: string
  engine: string
  /** The route's title, which its bar keeps while the instance loads or fails to. */
  title?: string
  /**
   * The engine's dialect, which decides where an incident row and the history lead; Camunda 7's
   * where unknown. On a Camunda 8 cluster the view writes only an incident's retry, its own
   * variables (#842 S9) and, under admin, the cancel of a root instance (S8), where the cluster
   * takes them, and its model context says what it writes.
   */
  dialect?: EngineDialect | undefined
  /** The root incident in focus (a board's drill onto a cluster's incident). */
  incidentId?: string
}) {
  const t = useT()
  const { data, guard, notice, refreshError, loadError, actions, tasks } = useInstanceDetail(props)
  const { dialect, incidentId: focus } = props

  if (!data && isUnknownInstance(loadError)) {
    const { processInstanceId, engine, title } = props
    return <UnknownInstanceState instanceId={processInstanceId} engine={engine} title={title} />
  }
  if (!data) return guard

  const { instance } = data
  const { engineId } = actions
  const parts = { data, actions, tasks }
  const counts = instanceCounts(parts)
  const reads: DialectReads = {
    opensIncidents: routeServes("incident-detail", dialect),
    pagesHistory: pagesHistory(dialect),
    ...(focus === undefined ? {} : { focus }),
    dialect,
  }

  return (
    <DetailPage
      header={
        <InstanceBar
          data={data}
          actions={actions}
          openIncidentCount={counts.openIncidentCount}
          dialect={dialect}
        />
      }
      notice={notice}
      // No facts block: the bar holds the state and the open incidents, the tabs count the rest.
      diagram={
        <InstanceDiagramSection data={data} engineId={engineId} visibleTasks={tasks.visibleTasks} />
      }
      tabs={instanceTabs(t, parts, counts, reads)}
      defaultTab={defaultTabOf(parts, counts, focus)}
    >
      <InstanceModelContext
        instance={instance}
        engineId={engineId}
        cancelled={actions.cancelled}
        unconfirmed={refreshError !== null}
        isSuspended={actions.isSuspended}
        openIncidentCount={counts.openIncidentCount}
        callerInstanceId={data.callerInstanceId}
        dialect={dialect}
        atLeast={data.incidentCountAtLeast === true}
      />
      <InstanceActionDialogs actions={actions} />
    </DetailPage>
  )
}
