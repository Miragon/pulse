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
  PagedRows,
  QueryFallback,
  TableSkeleton,
  WidgetShell,
  usePagedListView,
  HostModelContext,
} from "@miragon/pulse-widget-shell/widgets"
import { variableConditionsMostOf } from "../../lib/shared/variable-conditions-most.js"
import { useState } from "react"
import {
  type EngineDialect,
  LIST_PAGE_SIZE,
  type ListTenant,
  type ProcessInstanceRow,
  type ProcessInstancesData,
  type VariableConditionData,
} from "../../view-models.js"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../../tool-names.js"
import { InstancesHeader, tenantWords } from "./list-header.js"
import { InstanceRows } from "./instance-rows.js"
import { useHandOff, useHandOffsShown } from "../lib/hand-off.js"
import { describeInstancesView, type InstanceChip } from "./hand-offs.js"
import { atLeastShowing } from "../lib/at-least-showing.js"
import { CHIP_ALL, CHIP_SUSPENDED, instanceScopes, isLowerBound } from "./counts.js"
import { useT } from "../../messages/use-t.js"
import { instancesFilterArgs, type InstancesScope } from "./list-parts.js"
import {
  ConditionsBar,
  isRefusedCondition,
  RefusedConditions,
  useInstanceConditions,
} from "./conditions.js"
import { NamesNotes, useVariableNames } from "./condition-entry.js"

export type { ProcessInstancesData }

/**
 * Under a Camunda 7 list by conditions of a key in several tenants: the one tenant it searches,
 * where the view names none, since the list without them spans every tenant (#980), and the way to
 * another. A cluster's list of a key reads one tenant either way, which its bar names.
 */
function OneTenantNote({ list, data, cluster }: InstancesParts) {
  const t = useT()
  const { onlyTenant: tenant, filters } = data
  const narrowed = filters.businessKey !== undefined || filters.variables !== undefined
  if (cluster || !narrowed || tenant === undefined || list.tenantChosen) return null
  return (
    <p role="status" className="px-gutter text-small text-muted-foreground py-1">
      {t("processInstances.oneTenant", { tenant: tenantWords(t, tenant) })}
    </p>
  )
}

/** A page's total for the paged list: unread counts none. */
const totalOf = (data: ProcessInstancesData) => data.totalCount ?? 0

/** A page's cursor of the page after it: a Camunda 8 cluster's; none on Camunda 7, paged by offset. */
const nextOf = (data: ProcessInstancesData) => data.next

/** The conditions the route opened the list on (#980): an exact business key, variable conditions. */
interface OpenedConditions {
  businessKey?: string | undefined
  variables?: readonly VariableConditionData[] | undefined
}

/**
 * The list on its scope, search and conditions, page by page through the route's engine and
 * process: by offset on Camunda 7, by the cursor a page names on a Camunda 8 cluster and on a list
 * by conditions, which reads as a cluster's on every dialect. The scope a segment picks and the
 * conditions are server-side filters (`instancesFilterArgs`, `useInstanceConditions`), which every
 * page keeps; the Suspended scope of a list whose suspension Pulse does not read (a cluster's, one
 * by conditions) reads nothing and says so (`unread`).
 */
function useInstancesList(
  initialData: ProcessInstancesData | null,
  engine: string,
  scope: InstancesScope,
  { cluster, opened }: { cluster: boolean; opened: OpenedConditions },
) {
  const [activeChip, setActiveChip] = useState<InstanceChip>(CHIP_ALL)
  const conditions = useInstanceConditions(opened)
  const wholeKey = cluster || conditions.byConditions
  const unread = wholeKey && activeChip === CHIP_SUSPENDED
  const readChip = unread ? CHIP_ALL : activeChip
  const tenant = scope.onlyTenant === undefined ? "*" : scope.onlyTenant
  const list = usePagedListView<ProcessInstanceRow, ProcessInstancesData>({
    initialData,
    key: ["engine:process-instances", engine, scope.processDefinitionKey ?? null, tenant],
    tool: ENGINE_PROCESS_INSTANCES_DATA,
    args: { ...instancesFilterArgs(engine, scope, readChip), ...conditions.args },
    searchArg: "search",
    // The route's page is the one of the conditions it opened on, so another drops it.
    filtersActive: readChip !== CHIP_ALL || conditions.changed,
    pageSize: LIST_PAGE_SIZE,
    ready: true,
    selectItems: (d) => d.instances,
    selectTotal: totalOf,
    selectNext: nextOf,
  })
  const tenantChosen = scope.onlyTenant !== undefined
  return { ...list, activeChip, setActiveChip, unread, wholeKey, conditions, tenantChosen }
}

/** What the view's parts read: the list, its page on screen, the view's title and its engine. */
interface InstancesParts {
  list: ReturnType<typeof useInstancesList>
  data: ProcessInstancesData
  title: string
  engine: string
  /** A Camunda 8 cluster's list: its search matches a whole business key, its suspension unread. */
  cluster: boolean
  /** How many variable conditions the list takes on its engine's dialect. */
  most: number
}

/** Why the list reads no suspension, where it reads none: a cluster's, or one by conditions. */
function suspensionNote(t: ReturnType<typeof useT>, { list, cluster }: InstancesParts) {
  if (cluster) return t("processInstances.suspendedUnread")
  return list.wholeKey ? t("processInstances.suspendedUnreadConditions") : undefined
}

/**
 * What the list matches on screen: the paged list's total, a lower bound where a cluster stopped
 * counting, unread (null) where it counted none or its scope reads nothing.
 */
function matchingOf({ list, data }: Pick<InstancesParts, "list" | "data">): Count {
  if (list.unread || data.totalCount === null) return null
  return isLowerBound(data, "totalCount") ? { atLeast: list.paged.total } : list.paged.total
}

/** The bar's row wraps at any width, its rows its gap apart: a chip each condition. */
const WRAPPING = "[&>div]:flex-wrap [&>div]:py-1"

/**
 * The view's bar, then the list's filters under it, from edge to edge: the scope segments first,
 * then the entry's key and the search (the webview's filter bar), then the conditions' chips. Busy
 * while a scope's page loads; its controls wrap at any width, so chips never widen the view. What
 * the entry's key does not offer, the variable names' failure and the one tenant conditions search
 * stand under the bar.
 */
function InstancesBars(parts: InstancesParts) {
  const { list, data, title, engine } = parts
  const t = useT()
  const { paged } = list
  const wholeKey = list.wholeKey
  const names = useVariableNames(engine, data.namesDefinitionId)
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
      <Toolbar className={WRAPPING}>
        <SegmentedControl
          ariaLabel={t("processInstances.scopeLabel")}
          options={instanceScopes(t, data, suspensionNote(t, parts))}
          value={list.activeChip}
          onChange={list.setActiveChip}
          busy={paged.refreshing}
        />
        <ConditionsBar
          conditions={list.conditions.conditions}
          onConditions={list.conditions.setConditions}
          names={names}
          most={parts.most}
          search={
            <SearchField
              value={list.search}
              onChange={list.setSearch}
              delayMs={0}
              placeholder={t(
                wholeKey
                  ? "processInstances.searchPlaceholderCluster"
                  : "processInstances.searchPlaceholder",
              )}
              aria-label={t(
                wholeKey ? "processInstances.searchLabelCluster" : "processInstances.searchLabel",
              )}
            />
          }
        />
      </Toolbar>
      <NamesNotes
        names={names}
        most={parts.most}
        held={list.conditions.conditions.variables.length}
      />
      <OneTenantNote {...parts} />
    </>
  )
}

/**
 * Keep the agent aware of what the operator is looking at so it can offer the obvious next steps
 * (drill into an instance, retry/suspend, etc.).
 */
function InstancesModelContext({
  list,
  data,
  engine,
}: Pick<InstancesParts, "list" | "data" | "engine">) {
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

/**
 * The rows and the footer under the bars; a cluster's Suspended scope reads nothing and says why
 * in their place. A total a cluster stopped at reads as a lower bound in the footer too.
 */
function InstancesBody(parts: InstancesParts & { actions: boolean }) {
  const t = useT()
  const showing = useUiMessages().listFooter.showing
  const { list, data } = parts
  const { paged } = list
  if (isRefusedCondition(paged.error)) {
    return <RefusedConditions onClear={() => clearVariables(list)} />
  }
  if (list.unread) {
    return <TableEmptyState>{suspensionNote(t, parts)}</TableEmptyState>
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

/** Removes the list's variable conditions, the way out of a list whose conditions were refused. */
function clearVariables(list: InstancesParts["list"]) {
  const { conditions, setConditions } = list.conditions
  setConditions({ ...conditions, variables: [] })
}

export function ProcessInstancesView({
  data: initialData = null,
  processDefinitionKey,
  onlyTenant,
  businessKey,
  variables,
  engine,
  dialect,
}: {
  data?: ProcessInstancesData | null
  processDefinitionKey?: string
  /** The tenant a process opened its instances in (null: none); absent, every tenant's. */
  onlyTenant?: ListTenant
  /** The exact business key the route opened the list on (#980). */
  businessKey?: string | undefined
  /** The variable conditions the route opened the list on (#980). */
  variables?: readonly VariableConditionData[] | undefined
  engine: string
  /** The engine's dialect: a Camunda 8 cluster's list searches and pages its own way. */
  dialect?: EngineDialect | undefined
}) {
  const t = useT()
  const handOffs = useHandOffsShown()
  const cluster = dialect === "c8"
  const list = useInstancesList(
    initialData,
    engine,
    { processDefinitionKey, onlyTenant },
    { cluster, opened: { businessKey, variables } },
  )
  const { paged } = list
  // The page on screen, its filters the echo of that page, never the request: an in-flight or
  // failed query still shows the previous result.
  const data = paged.firstPage

  if (!data) {
    // Loading or failed, the route keeps a title, the page's one heading: its process by key.
    return (
      <WidgetShell
        header={<WidgetHeader title={processDefinitionKey ?? t("common.runningInstances")} />}
      >
        {isRefusedCondition(paged.error) ? (
          <RefusedConditions onClear={() => clearVariables(list)} />
        ) : (
          <QueryFallback
            isError={!!paged.error}
            error={paged.error}
            errorTitle={t("processInstances.loadError")}
            onRetry={paged.retry}
            skeleton={<TableSkeleton />}
          />
        )}
      </WidgetShell>
    )
  }

  const title =
    data.processDefinitionName ?? data.processDefinitionKey ?? t("common.runningInstances")
  // A row's one further action is the hand-off of an instance with an open incident.
  const actions = handOffs && paged.items.some((row) => row.hasIncident)
  const parts = { list, data, title, engine, cluster, most: variableConditionsMostOf(dialect) }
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
  businessKey?: string | undefined
  variables?: readonly VariableConditionData[] | undefined
  engine: string
  dialect?: EngineDialect | undefined
}) {
  return <ProcessInstancesView {...props} />
}
