import { useState } from "react"
import {
  FreshnessStamp,
  Button,
  Icon,
  LogText,
  SectionHeading,
  TableEmptyState,
  formatInstant,
  formatNumber,
  formatRelativeTime,
  FilterBar,
  StatusBadge,
  WidgetHeader,
  PagedListFooter,
  SITUATION_TONES,
} from "@miragon/pulse-ui"
import {
  HandOffButton,
  ListTable,
  PagedRows,
  ViewDataState,
  WidgetShell,
  usePagedListView,
  HostModelContext,
} from "@miragon/pulse-widget-shell/widgets"
import { Workflow } from "lucide-react"
import {
  LIST_PAGE_SIZE,
  type ClusterDetailData,
  type ClusterIncidentRow,
  type EngineDialect,
} from "../view-models.js"
import { ClusterKpis, CountedByMessage, searchesKeys } from "./cluster-detail-counts.js"
import { IncidentRow, rowLabels } from "./cluster-detail-row.js"
import { DetailPage } from "./detail-page.js"
import { useNav } from "./navigation.js"
import { ENGINE_CLUSTER_DETAIL_DATA } from "../tool-names.js"
import {
  clusterCountFacts,
  clusterKeyParts,
  clusterScanComplete,
  remediationHandOff,
} from "./remediation.js"
import { useClusterCancelRuns, useFixReach, useRetryRuns } from "./lib/engine-action.js"
import { useHandOff, useHandOffsShown, type ViewContext } from "./lib/hand-off.js"
import { useT } from "../messages/use-t.js"
import { incidentTypeWords } from "./lib/incident-type.js"

/**
 * What the model hears of a Camunda 8 cluster: read-only, or one that takes the contract's writes,
 * the retry (#842 S6) and the variable change (S9), under admin the cancel of a root instance too
 * (S8), as the cockpit's and an instance's contexts say them; a cause's remediation proposes the
 * first two. Static text, which `scripts/hand-off-refs.test.mjs` reads.
 */
const CLUSTER_READ_ONLY =
  "The operator is inspecting ONE failure cluster of a Camunda 8 cluster, which Pulse reads and never changes: its incidents, each by its instance. Explain it; draft a ticket if it needs a fix."
const CLUSTER_PROPOSALS =
  ": its incidents, each by its instance. Propose a retry or a variable change only scoped to this cluster where one helps; draft a ticket if it needs another fix."
const CLUSTER_RETRIES =
  "The operator is inspecting ONE failure cluster of a Camunda 8 cluster, where Pulse retries an incident of a job without retries or sets an instance's own variable, and changes nothing else" +
  CLUSTER_PROPOSALS
const CLUSTER_CANCELS =
  "The operator is inspecting ONE failure cluster of a Camunda 8 cluster, where Pulse retries an incident of a job without retries, sets an instance's own variable or cancels a root instance, and changes nothing else" +
  CLUSTER_PROPOSALS

/** Which of the contract's writes run on the cluster here: the retry, and with it the variable change, and the cancel. */
interface ClusterWrites {
  writable: boolean
  cancels: boolean
}

/**
 * Grounding context; the sample message is engine text, quoted, never inlined. A Camunda 8 cluster
 * (`dialect` c8) is read-only unless it takes the retry here (`writes.writable`, the retry's
 * gate): the model is offered a diagnosis, or a retry or a variable change, never another
 * remediation it would run.
 */
export function describeCluster(
  data: ClusterDetailData,
  dialect?: EngineDialect,
  writes: ClusterWrites = { writable: false, cancels: false },
): ViewContext {
  const cluster = dialect === "c8"
  // The scanned incidents' keys ("(unknown)" dropped) scope only while the
  // scan held the whole cluster.
  const keys = clusterKeyParts(data, data.processDefinitionKeys)
  return {
    summary: cluster
      ? writes.writable
        ? writes.cancels
          ? CLUSTER_CANCELS
          : CLUSTER_RETRIES
        : CLUSTER_READ_ONLY
      : "The operator is inspecting ONE failure cluster: its root incidents, each by its instance. Propose remediation only scoped to this cluster.",
    ids: {
      engine: data.engineId,
      activityId: data.activityId,
      incidentType: data.incidentType,
      processDefinitionKey: keys.processDefinitionKey,
      processDefinitionKeyIn: keys.processDefinitionKeyIn,
    },
    // Counts a capped scan cannot vouch for are a lower bound or left out,
    // never a 0 (#335); the list then covers only the newest scanned ones.
    facts: {
      ...clusterCountFacts(data),
      scannedProcessDefinitionKeys: keys.scannedProcessDefinitionKeys,
      // A cluster's count it stopped at is a lower bound, as the total is; Camunda 7's is exact.
      ...(data.lastHourCountAtLeast === true
        ? { lastHourAtLeast: data.lastHourCount }
        : { lastHour: data.lastHourCount }),
      firstSeen: data.firstSeen,
      latestIncident: data.latestIncident,
      listCoversNewest: listCapped(data) ? data.scannedIncidentCount : undefined,
      ...(cluster ? { dialect, readOnly: !writes.writable } : {}),
    },
    untrusted: [{ label: "sampleMessage", text: data.representativeMessage }],
  }
}

/** The route's cluster identity and engine: loadMore() pages that cluster, never the default engine. */
interface ClusterRoute {
  engine: string
  activityId: string
  incidentType: string
  messageSignature?: string
}

/** The route's engine's dialect: where a row opens and what the search finds. */
interface ClusterDialect {
  dialect?: EngineDialect | undefined
}

function clusterFeedArgs({ engine, activityId, incidentType, messageSignature }: ClusterRoute) {
  const args: Record<string, unknown> = { engine, activityId, incidentType }
  if (messageSignature) args.messageSignature = messageSignature
  return args
}

/** The process a row names by its name (#322 U13), else null. */
function processNameOf(data: ClusterDetailData, key: string): string | null {
  return (
    data.incidents.find((row) => row.processDefinitionKey === key && row.processDefinitionName)
      ?.processDefinitionName ?? null
  )
}

/** By name where a row carries one (#322 U13), else by key. */
function clusterProcesses(data: ClusterDetailData, unknown: string): string {
  return (
    data.processDefinitionKeys.map((key) => processNameOf(data, key) ?? key).join(", ") || unknown
  )
}

/** When the cluster began, relative to now, the whole instant in its title. */
function FirstSeen({ at }: { at: string }) {
  const t = useT()
  return (
    <span title={formatInstant(at)}>
      {t("clusterDetail.firstSeen", { time: formatRelativeTime(at) })}
    </span>
  )
}

function ClusterHeader({
  data,
  engineId,
  dialect,
}: { data: ClusterDetailData; engineId: string } & ClusterDialect) {
  const t = useT()
  const go = useNav()
  const { ask } = useHandOff()
  // A hand-off the host hides and no process to open: the bar has no action group.
  const handOffs = useHandOffsShown()
  // The one process the cluster lies in, its key in its versions' tenant; none for several.
  const { process } = data
  // On a cluster a fix runs only where its retry takes the cause's type (c8-core's rule), else a
  // writable cluster's diagnosis may propose a variable's change.
  const reach = useFixReach(engineId, dialect, [data.incidentType])
  const handOff = remediationHandOff(
    {
      activityId: data.activityId,
      incidentType: data.incidentType,
      incidentCount: data.incidentCount,
      // A cluster's count past its cap is a lower bound, which the hand-off says as one.
      incidentCountAtLeast: data.incidentCountAtLeast,
      scannedIncidentCount: data.scannedIncidentCount,
      processDefinitionKeys: data.processDefinitionKeys,
      representativeMessage: data.representativeMessage,
    },
    engineId,
    reach,
  )
  return (
    <WidgetHeader
      badge={
        <StatusBadge tone={SITUATION_TONES.openIncident}>
          {incidentTypeWords(data.incidentType, t)}
        </StatusBadge>
      }
      // The activity by its name; its BPMN id only where it has none (#322 U13).
      title={data.activityName ?? <span className="font-mono">{data.activityId}</span>}
      // The facts the KPIs do not hold: where, and since when (a point in time is a fact of the
      // line, not a KPI tile it would not fit in, #322 U12); the affected count is the first KPI.
      sub={
        <>
          <span>
            {t("clusterDetail.affectedAcross", {
              keys: clusterProcesses(data, t("clusterDetail.unknownKeys")),
            })}
          </span>
          {data.firstSeen && (
            <>
              <span aria-hidden="true">·</span>
              <FirstSeen at={data.firstSeen} />
            </>
          )}
        </>
      }
      freshness={<FreshnessStamp at={data.fetchedAt} />}
      actions={
        (process !== null || handOffs) && (
          <>
            {process !== null && (
              <Button
                type="button"
                variant="toolbar"
                size="sm"
                onClick={() =>
                  go({
                    type: "process-detail",
                    ...process,
                    label: processNameOf(data, process.processDefinitionKey) ?? undefined,
                  })
                }
              >
                <Icon icon={Workflow} />
                {t("clusterDetail.viewProcess")}
              </Button>
            )}
            <HandOffButton
              action={reach === "fix" ? "planFix" : "explainError"}
              variant="toolbar"
              prompt={ask(handOff)}
            />
          </>
        )
      }
    />
  )
}

/** When the cluster outruns the scan, the footer says its total is the scan's share, not the cluster's size. */
function listCapped(data: ClusterDetailData): boolean {
  return !clusterScanComplete(data)
}

/** Only a cluster spanning several processes needs the process column. */
function spansProcesses(data: ClusterDetailData): boolean {
  return data.processDefinitionKeys.length > 1
}

/**
 * Whether the rows carry business keys, read from an unsearched page and kept while a search
 * narrows it, so the search box keeps saying what it finds: a business key or an id, or an id
 * alone where no row has a key (a called instance has none).
 */
function useKeyedRows(rows: readonly ClusterIncidentRow[], searching: boolean): boolean {
  const keyed = rows.some((row) => !!row.businessKey)
  const [kept, setKept] = useState(keyed)
  if (!searching && kept !== keyed) setKept(keyed)
  return searching ? kept : keyed
}

/** Drill-in for ONE failure cluster, between the engine overview's cluster list and the single-incident detail. */
function ClusterDetailView({
  data: initialData = null,
  title,
  dialect,
  ...route
}: ClusterRoute & ClusterDialect & { data?: ClusterDetailData | null; title?: string }) {
  const t = useT()
  const { engine, activityId, incidentType, messageSignature } = route
  // SERVER-side, so the search covers the whole cluster, not just the loaded page.
  const { paged, search, setSearch, interacted } = usePagedListView<
    ClusterIncidentRow,
    ClusterDetailData
  >({
    initialData,
    key: ["engine:cluster-detail", engine, activityId, incidentType, messageSignature ?? null],
    tool: ENGINE_CLUSTER_DETAIL_DATA,
    args: clusterFeedArgs(route),
    searchArg: "businessKeyLike",
    pageSize: LIST_PAGE_SIZE,
    ready: true,
    selectItems: (d) => d.incidents,
    selectTotal: (d) => d.totalMatching,
  })
  const data = paged.firstPage
  const keyed = useKeyedRows(paged.items, search.trim() !== "") && searchesKeys(dialect)
  const labelOf = rowLabels(t, paged.items)

  if (!data) {
    // Loading or failed, the route keeps its title, the page's one heading.
    return (
      <WidgetShell header={title && <WidgetHeader title={title} />}>
        <ViewDataState
          loading={paged.loading}
          error={paged.error}
          onRetry={paged.retry}
          loadingText={t("clusterDetail.loading")}
          emptyText={t("clusterDetail.noData")}
        />
      </WidgetShell>
    )
  }

  return (
    <DetailPage
      header={<ClusterHeader data={data} engineId={engine} dialect={dialect} />}
      summary={
        <>
          <ClusterKpis data={data} />
          <CountedByMessage data={data} />
        </>
      }
      /* A single content block, no tabs: the failure message stays beside its instances. */
      content={
        <>
          {data.representativeMessage && (
            <div>
              <SectionHeading as="h2" title={t("clusterDetail.failureMessage")} className="mb-1" />
              <LogText kind="message" text={data.representativeMessage} />
            </div>
          )}

          {/* No name of its own: the table's region is the one landmark named after the incidents. */}
          <section className="flex flex-col gap-2">
            <SectionHeading as="h2" title={t("clusterDetail.affectedInstances")} className="mb-0" />
            <FilterBar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder={
                keyed
                  ? t("clusterDetail.searchPlaceholder")
                  : t("clusterDetail.searchPlaceholderId")
              }
              searchAriaLabel={
                keyed ? t("clusterDetail.searchLabel") : t("clusterDetail.searchLabelId")
              }
              chips={[]}
              onChipToggle={() => undefined}
              // A bar inside the content reaches the card's edges, as a view's tab bar does.
              className="-mx-gutter"
            />
            <PagedRows paged={paged}>
              {paged.items.length === 0 ? (
                <TableEmptyState>
                  {interacted ? t("clusterDetail.noMatch") : t("clusterDetail.noMatchingIncidents")}
                </TableEmptyState>
              ) : (
                <ListTable
                  ariaLabel={t("clusterDetail.affectedInstances")}
                  columns={[
                    // The instance whole while there is room; the process gives way first.
                    { label: t("clusterDetail.colInstance"), fit: true },
                    ...(spansProcesses(data)
                      ? [{ label: t("clusterDetail.colProcess"), hideBelow: "sm" as const }]
                      : []),
                    // The time gives way first in a narrow card, as in the incident tables.
                    { label: t("clusterDetail.colOccurred"), align: "right", hideBelow: "md" },
                  ]}
                >
                  {paged.items.map((row) => (
                    <IncidentRow
                      // The engine can report rows without an incident id: fall back to
                      // instance+timestamp so React keys stay unique per incident row.
                      key={row.incidentId || `${row.processInstanceId}-${row.incidentTimestamp}`}
                      row={row}
                      label={labelOf(row)}
                      activityName={data.activityName}
                      showProcess={spansProcesses(data)}
                      dialect={dialect}
                    />
                  ))}
                </ListTable>
              )}
            </PagedRows>
            <PagedListFooter
              paged={paged}
              noun={(total) => t("clusterDetail.footerNoun", { count: total })}
              labels={paged.footerLabels}
            />
            {listCapped(data) && (
              <p className="text-muted-foreground text-small">
                {t("clusterDetail.listCapped", { count: formatNumber(data.scannedIncidentCount) })}
              </p>
            )}
          </section>
        </>
      }
    >
      <ClusterModelContext data={data} dialect={dialect} />
    </DetailPage>
  )
}

function ClusterModelContext({
  data,
  dialect,
}: {
  data: ClusterDetailData
  dialect: EngineDialect | undefined
}) {
  const { context } = useHandOff()
  const writable = useRetryRuns(data.engineId, dialect)
  const cancels = useClusterCancelRuns(data.engineId, dialect)
  return (
    <HostModelContext content={context(describeCluster(data, dialect, { writable, cancels }))}>
      {null}
    </HostModelContext>
  )
}

export function ClusterDetailWidget(
  props: ClusterRoute & ClusterDialect & { data: ClusterDetailData | null; title?: string },
) {
  return <ClusterDetailView {...props} />
}
