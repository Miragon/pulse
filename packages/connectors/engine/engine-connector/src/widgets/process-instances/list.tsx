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
  type AskedConditions,
  ConditionsBar,
  RefusedConditions,
  sameConditions,
  useInstanceConditions,
} from "./conditions.js"
import { BarNote, NamesNotes, useVariableNames } from "./condition-entry.js"
import { isRefusedCondition } from "../../lib/shared/refused-condition.js"

export type { ProcessInstancesData }

/**
 * What conditions change on a Camunda 7 list (#980), under its bar: a search beside them finds a
 * whole business key, where it found a part of one without them; and of a key in several tenants
 * they search one, where the view names none, since the list without them spans every tenant, with
 * the way to another. A cluster's list does both either way, as its search and its bar say.
 */
function ConditionsNotes({ list, data, cluster }: InstancesParts) {
  const t = useT()
  const { onlyTenant: tenant, filters } = data
  if (cluster || (filters.businessKey ?? filters.variables) === undefined) return null
  return (
    <>
      {filters.search && <BarNote>{t("processInstances.wholeKeyOnly")}</BarNote>}
      {tenant !== undefined && !list.tenantChosen && (
        <BarNote>{t("processInstances.oneTenant", { tenant: tenantWords(t, tenant) })}</BarNote>
      )}
    </>
  )
}

/** A page's total for the paged list: unread counts none. */
const totalOf = (data: ProcessInstancesData) => data.totalCount ?? 0

/** A page's cursor of the page after it: a Camunda 8 cluster's; none on Camunda 7, paged by offset. */
const nextOf = (data: ProcessInstancesData) => data.next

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
  { cluster, route }: { cluster: boolean; route: AskedConditions },
) {
  const [activeChip, setActiveChip] = useState<InstanceChip>(CHIP_ALL)
  const conditions = useInstanceConditions(scope, route)
  const wholeKey = cluster || conditions.byConditions
  const unread = wholeKey && activeChip === CHIP_SUSPENDED
  const readChip = unread ? CHIP_ALL : activeChip
  const list = usePagedListView<ProcessInstanceRow, ProcessInstancesData>({
    // The handed-in page is the one of the conditions it echoes, so others read their own.
    initialData: sameConditions(initialData?.filters ?? {}, route) ? initialData : null,
    // The route mounts another process or tenant anew, and `args` name both.
    key: ["engine:process-instances", engine],
    tool: ENGINE_PROCESS_INSTANCES_DATA,
    args: { ...instancesFilterArgs(engine, scope, readChip), ...conditions.args },
    // A business key takes the search field's place, so no text typed before filters unseen.
    ...(route.businessKey === undefined && { searchArg: "search" }),
    filtersActive: readChip !== CHIP_ALL,
    pageSize: LIST_PAGE_SIZE,
    ready: true,
    selectItems: (d) => d.instances,
    selectTotal: totalOf,
    selectNext: nextOf,
    isRefusal: isRefusedCondition,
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
const WRAPPING = "*:flex-wrap *:py-1"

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
          conditions={list.conditions}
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
      <NamesNotes names={names} most={parts.most} held={list.conditions.variables.length} />
      <ConditionsNotes {...parts} />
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
    return <RefusedConditions onClear={list.conditions.clear} />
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

/** The instances route: a view of its own, its bar, the filters and the list. */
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
  /** The exact business key the route names (#980). */
  businessKey?: string | undefined
  /** The variable conditions the route names (#980), which the list's chips change. */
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
    { cluster, route: { businessKey, variables } },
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
          <RefusedConditions onClear={list.conditions.clear} />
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
