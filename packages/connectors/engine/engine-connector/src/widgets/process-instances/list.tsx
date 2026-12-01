import {
  type Count,
  TableEmptyState,
  PagedListFooter,
  SearchField,
  SegmentedControl,
  Toolbar,
  WidgetHeader,
  useUiMessages,
} from "@miragon/pulse-ui"
import {
  ListTable,
  PagedRows,
  QueryFallback,
  TableSkeleton,
  WidgetShell,
  usePagedListView,
  HostModelContext,
} from "@miragon/pulse-widget-shell/widgets"
import { useState } from "react"
import {
  type EngineDialect,
  LIST_PAGE_SIZE,
  type ListTenant,
  type ProcessInstanceRow,
  type ProcessInstancesData,
} from "../../view-models.js"
import { useNav } from "../navigation.js"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../../tool-names.js"
import { InstancesHeader } from "./list-header.js"
import { InstanceRow } from "./instance-row.js"
import { useHandOff, useHandOffsShown } from "../lib/hand-off.js"
import { describeInstancesView, type InstanceChip } from "./hand-offs.js"
import { atLeastShowing } from "../lib/at-least-showing.js"
import { CHIP_ALL, CHIP_SUSPENDED, instanceScopes, isLowerBound } from "./counts.js"
import { instanceName } from "../lib/write-feedback.js"
import { useT } from "../../messages/use-t.js"
import { instanceColumns, instancesFilterArgs, type InstancesScope } from "./list-parts.js"

export type { ProcessInstancesData }

/** A page's total for the paged list: unread counts none. */
const totalOf = (data: ProcessInstancesData) => data.totalCount ?? 0

/** A page's cursor of the page after it: a Camunda 8 cluster's; none on Camunda 7, paged by offset. */
const nextOf = (data: ProcessInstancesData) => data.next

/**
 * The list on its scope and search, page by page through the route's engine and process: by
 * offset on Camunda 7, by the cursor a page names on a Camunda 8 cluster. The scope a segment picks
 * is a server-side filter (`instancesFilterArgs`); a cluster's Suspended scope, whose suspension
 * Pulse does not read, reads nothing and says so (`unread`).
 */
function useInstancesList(
  initialData: ProcessInstancesData | null,
  engine: string,
  scope: InstancesScope,
  cluster: boolean,
) {
  const [activeChip, setActiveChip] = useState<InstanceChip>(CHIP_ALL)
  const unread = cluster && activeChip === CHIP_SUSPENDED
  const readChip = unread ? CHIP_ALL : activeChip
  const tenant = scope.onlyTenant === undefined ? "*" : scope.onlyTenant
  const list = usePagedListView<ProcessInstanceRow, ProcessInstancesData>({
    initialData,
    key: ["engine:process-instances", engine, scope.processDefinitionKey ?? null, tenant],
    tool: ENGINE_PROCESS_INSTANCES_DATA,
    args: instancesFilterArgs(engine, scope, readChip),
    searchArg: "search",
    filtersActive: readChip !== CHIP_ALL,
    pageSize: LIST_PAGE_SIZE,
    ready: true,
    selectItems: (d) => d.instances,
    selectTotal: totalOf,
    selectNext: nextOf,
  })
  return { ...list, activeChip, setActiveChip, unread }
}

/** What the view's parts read: the list, its page on screen, the view's title and its engine. */
interface InstancesParts {
  list: ReturnType<typeof useInstancesList>
  data: ProcessInstancesData
  title: string
  engine: string
  /** A Camunda 8 cluster's list: its search matches a whole business key, its suspension unread. */
  cluster: boolean
}

/**
 * What the list matches on screen: the paged list's total, a lower bound where a cluster stopped
 * counting, unread (null) where it counted none or its scope reads nothing.
 */
function matchingOf({ list, data }: Pick<InstancesParts, "list" | "data">): Count {
  if (list.unread || data.totalCount === null) return null
  return isLowerBound(data, "totalCount") ? { atLeast: list.paged.total } : list.paged.total
}

/**
 * The view's bar, then the list's filters under it, from edge to edge: the scope segments first,
 * then the search (the webview's filter bar). Busy while a scope's page loads.
 */
function InstancesBars({ list, data, title, engine, cluster }: InstancesParts) {
  const t = useT()
  const { paged } = list
  return (
    <>
      <InstancesHeader
        title={title}
        processName={data.processDefinitionName ?? null}
        scopedKey={data.processDefinitionKey}
        tenant={data.onlyTenant}
        total={matchingOf({ list, data })}
        engine={engine}
        filters={data.filters}
        fetchedAt={data.fetchedAt}
      />
      <Toolbar>
        <SegmentedControl
          ariaLabel={t("processInstances.scopeLabel")}
          options={instanceScopes(t, data, cluster)}
          value={list.activeChip}
          onChange={list.setActiveChip}
          busy={paged.refreshing}
        />
        <SearchField
          value={list.search}
          onChange={list.setSearch}
          delayMs={0}
          placeholder={t(
            cluster
              ? "processInstances.searchPlaceholderCluster"
              : "processInstances.searchPlaceholder",
          )}
          aria-label={t(
            cluster ? "processInstances.searchLabelCluster" : "processInstances.searchLabel",
          )}
        />
      </Toolbar>
    </>
  )
}

/**
 * Keep the agent aware of what the operator is looking at so it can offer the obvious next steps
 * (drill into an instance, retry/suspend, etc.).
 */
function InstancesModelContext({ list, data, engine }: Omit<InstancesParts, "title" | "cluster">) {
  const { context } = useHandOff()
  const { paged } = list
  return (
    <HostModelContext
      content={context(
        describeInstancesView({
          loadedCount: paged.items.length,
          total: matchingOf({ list, data }),
          scopedKey: data.processDefinitionKey,
          tenant: data.onlyTenant,
          processName: data.processDefinitionName ?? null,
          engine,
          filters: data.filters,
          previousResult: paged.stale,
        }),
      )}
    >
      {null}
    </HostModelContext>
  )
}

/** A row's drills: its instance, and its process where the row names one. */
function useRowDrills() {
  const go = useNav()
  return {
    openInstance: (instance: ProcessInstanceRow) =>
      go({
        type: "instance-detail",
        processInstanceId: instance.id,
        label: instanceName(instance.id, instance.businessKey),
      }),
    openProcess: (instance: ProcessInstanceRow) => {
      if (!instance.processDefinitionKey) return
      go({
        type: "process-detail",
        processDefinitionKey: instance.processDefinitionKey,
        ...(instance.tenantId === undefined ? {} : { tenantId: instance.tenantId }),
        label: instance.processDefinitionName ?? undefined,
      })
    },
  }
}

/**
 * What says the page holds no row: a cluster that lists no process to the server counts none
 * (`allCount` null on its first page), a search or a filter that matches nothing, or no instance
 * running; a search says what it matches, a cluster's a whole business key.
 */
function NoInstances({ list, data, cluster }: Pick<InstancesParts, "list" | "data" | "cluster">) {
  const t = useT()
  if (data.allCount === null) {
    return <TableEmptyState>{t("processInstances.unlisted")}</TableEmptyState>
  }
  const searchHint = cluster
    ? "processInstances.noMatchSearchCluster"
    : "processInstances.noMatchSearch"
  return (
    <TableEmptyState description={data.filters.search ? t(searchHint) : undefined}>
      {list.interacted ? t("processInstances.noMatch") : t("processInstances.noRunningInstances")}
    </TableEmptyState>
  )
}

/** The page's rows, each opening its instance and its process; else what says there are none. */
function InstanceRows({
  list,
  data,
  title,
  engine,
  cluster,
  actions,
}: InstancesParts & { actions: boolean }) {
  const t = useT()
  const drills = useRowDrills()
  const { paged } = list
  const scopedKey = data.processDefinitionKey
  if (paged.items.length === 0) return <NoInstances list={list} data={data} cluster={cluster} />
  return (
    <ListTable
      ariaLabel={
        title === t("processInstances.allTitle")
          ? title
          : t("processInstances.tableAriaLabel", { name: title })
      }
      columns={instanceColumns(t, !!scopedKey, actions)}
    >
      {paged.items.map((row) => (
        <InstanceRow
          key={row.id}
          row={row}
          processDefinitionKey={scopedKey}
          engine={engine}
          showProcessColumn={!scopedKey}
          actions={actions}
          onOpen={drills.openInstance}
          onOpenProcess={drills.openProcess}
        />
      ))}
    </ListTable>
  )
}

/**
 * The rows and the footer under the bars; a cluster's Suspended scope reads nothing and says why
 * in their place. A total a cluster stopped at reads as a lower bound in the footer too.
 */
function InstancesBody(parts: InstancesParts & { actions: boolean }) {
  const t = useT()
  const showing = useUiMessages().listFooter.showing
  const { list, data } = parts
  const { paged } = list
  if (list.unread) {
    return <TableEmptyState>{t("processInstances.suspendedUnread")}</TableEmptyState>
  }
  // The list's own footer labels (its Show all), and "of ≥ n" where its total is a lower bound.
  const footer = isLowerBound(data, "totalCount")
    ? { ...paged, footerLabels: { ...paged.footerLabels, showing: atLeastShowing(showing) } }
    : paged
  return (
    <>
      <PagedRows paged={paged}>
        <InstanceRows {...parts} />
      </PagedRows>
      {/* Also under an empty result: a failed search keeps the previous
          (empty) rows on screen, and its error + retry live in the footer. */}
      <PagedListFooter
        paged={footer}
        noun={(total) => t("processInstances.footerNoun", { count: total })}
        labels={footer.footerLabels}
      />
    </>
  )
}

export function ProcessInstancesView({
  data: initialData = null,
  processDefinitionKey,
  onlyTenant,
  engine,
  dialect,
}: {
  data?: ProcessInstancesData | null
  processDefinitionKey?: string
  /** The tenant a process opened its instances in (null: none); absent, every tenant's. */
  onlyTenant?: ListTenant
  engine: string
  /** The engine's dialect: a Camunda 8 cluster's list searches and pages its own way. */
  dialect?: EngineDialect | undefined
}) {
  const t = useT()
  const handOffs = useHandOffsShown()
  const cluster = dialect === "c8"
  const list = useInstancesList(initialData, engine, { processDefinitionKey, onlyTenant }, cluster)
  const { paged } = list
  // The page on screen, its filters the echo of that page, never the request: an in-flight or
  // failed query still shows the previous result.
  const data = paged.firstPage

  if (!data) {
    // Loading or failed, the route keeps a title, the page's one heading: its process by key.
    return (
      <WidgetShell
        header={<WidgetHeader title={processDefinitionKey ?? t("processInstances.allTitle")} />}
      >
        <QueryFallback
          isError={!!paged.error}
          error={paged.error}
          errorTitle={t("processInstances.loadError")}
          onRetry={paged.retry}
          skeleton={<TableSkeleton />}
        />
      </WidgetShell>
    )
  }

  const title =
    data.processDefinitionName ?? data.processDefinitionKey ?? t("processInstances.allTitle")
  // A row's one further action is the hand-off of an instance with an open incident.
  const actions = handOffs && paged.items.some((row) => row.hasIncident)
  const parts = { list, data, title, engine, cluster }
  return (
    <WidgetShell header={<InstancesBars {...parts} />}>
      <InstancesModelContext list={list} data={data} engine={engine} />
      <InstancesBody {...parts} actions={actions} />
    </WidgetShell>
  )
}

/** The instances route: a view of its own, its bar, the filters and the list. */
export function ProcessInstancesWidget(props: {
  data: ProcessInstancesData | null
  processDefinitionKey?: string
  onlyTenant?: ListTenant
  engine: string
  dialect?: EngineDialect | undefined
}) {
  return <ProcessInstancesView {...props} />
}
