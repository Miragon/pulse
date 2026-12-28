import { Fragment } from "react"
import {
  FreshnessStamp,
  PagedListFooter,
  SegmentedControl,
  Toolbar,
  WidgetHeader,
  formatCount,
  TableEmptyState,
  type SegmentedControlOption,
  useUiMessages,
} from "@miragon/pulse-ui"

import { type EngineDialect, type JobPanelData, LIST_PAGE_SIZE } from "../view-models.js"
import {
  type AskAiPrompt,
  HandOffButton,
  ListTable,
  type ListTableColumn,
  PagedRows,
  type PagedViewData,
  usePagedListView,
  ViewDataState,
  WidgetShell,
  HostModelContext,
} from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_JOBS_DATA } from "../tool-names.js"
import { useNav } from "./navigation.js"
import { useEngineAction } from "./lib/engine-action.js"
import { atLeastShowing } from "./lib/at-least-showing.js"
import { useHandOff } from "./lib/hand-off.js"
import { describeJobPanel, triageJobsHandOff, useJobHandOffs } from "./job-panel/job-context.js"
import { JobRetryError, JobRow, jobRowLabels, type RetryArgs } from "./job-panel/job-row.js"
import { allJobs, jobsFeedArgs, type JobsRoute, jobsWithoutRetries } from "./job-panel/jobs-list.js"
import { useT, type T } from "../messages/use-t.js"

export type { JobPanelData }

const SCOPE_ALL = "all"
const SCOPE_WITHOUT_RETRIES = "withoutRetries"

/** The list's two scopes: every job, or the jobs without retries (the feed's `failedOnly`). */
type JobScope = typeof SCOPE_ALL | typeof SCOPE_WITHOUT_RETRIES

type Job = JobPanelData["jobs"][number]

/** A page's cursor of the page after it: a Camunda 8 cluster's; none on Camunda 7, paged by offset. */
const nextOf = (data: JobPanelData) => data.next

const itemsOf = (data: JobPanelData) => data.jobs

const totalOf = (data: JobPanelData) => data.totalCount

/**
 * The jobs of the route's scope, page by page: by offset on Camunda 7, by the cursor a page names
 * on a Camunda 8 cluster. `seed` is the handed-in page 0 of the listed scope, if any.
 */
function useJobsList(
  seed: JobPanelData | null,
  route: JobsRoute,
): PagedViewData<Job, JobPanelData> {
  const { engine, processDefinitionKey, onlyTenant } = route
  return usePagedListView<Job, JobPanelData>({
    initialData: seed,
    // One list in either scope (the scope goes out in `args`): while the other scope's page loads,
    // the page on screen stays with its segment, busy, instead of the loading guard.
    key: [
      "engine:jobs",
      engine,
      processDefinitionKey ?? null,
      onlyTenant === undefined ? "*" : onlyTenant,
    ],
    tool: ENGINE_JOBS_DATA,
    args: jobsFeedArgs(route),
    ready: true,
    selectItems: itemsOf,
    selectTotal: totalOf,
    selectNext: nextOf,
    pageSize: LIST_PAGE_SIZE,
  }).paged
}

/** A job still failing: no retries left, and no retry of it done from this view (`done`). */
const failing =
  (done: ReadonlyMap<string, unknown>) =>
  (job: JobPanelData["jobs"][number]): boolean =>
    job.retries === 0 && !done.has(job.id)

/** The bar's count: the scope that is listed, the page on screen's, never the other one too. */
function shownCount(t: T, data: JobPanelData): string {
  return data.filters.failedOnly === true
    ? t("jobPanel.badgeWithoutRetries", { count: formatCount(jobsWithoutRetries(data)) })
    : t("jobPanel.badgeTotal", { count: formatCount(allJobs(data)) })
}

/** The table's columns for the scope on screen: its order is the feed's, retries first. */
function jobColumns(t: T, withoutRetries: boolean, actions: boolean): ListTableColumn[] {
  return [
    { label: t("common.activity") },
    { label: t("common.instance"), hideBelow: "lg" },
    // A column every row of the scope fills alike says nothing: without retries it is 0 throughout.
    ...(withoutRetries
      ? []
      : [{ label: t("jobPanel.colRetries"), align: "right" as const, sort: "ascending" as const }]),
    { label: t("common.error") },
    { label: t("jobPanel.colCreated"), align: "right", hideBelow: "md", fit: true },
    // No column that no row can fill: it would read as missing data.
    ...(actions
      ? [{ label: t("common.actions"), align: "right" as const, sticky: "sm" as const }]
      : []),
  ]
}

/**
 * The jobs' bar and, under it from edge to edge, their scope (the instance list's filter bar): the
 * engine in the title, the listed scope's count, the process it is scoped to, the triage hand-off
 * and when the numbers were read. Each segment counts its scope from the payload on screen,
 * whichever is checked, a lower bound (`≥ n`) where a Camunda 8 cluster stopped counting; the count
 * without retries alarms by its icon, never by a coloured number (invariant 6). Busy while a
 * scope's page loads.
 */
function JobsHeader({
  data,
  title,
  scope,
  onScope,
  busy,
  triage,
}: {
  data: JobPanelData
  title: string
  scope: JobScope
  onScope: (next: JobScope) => void
  busy: boolean
  /** The triage's prompt; null where the host shows no hand-off or no job lacks retries. */
  triage: AskAiPrompt | null
}) {
  const t = useT()
  const shownKey = data.filters.processDefinitionKey
  const scopedProcess = shownKey
    ? (data.jobs.find((j) => j.processDefinitionName)?.processDefinitionName ?? shownKey)
    : null
  const scopes: SegmentedControlOption<JobScope>[] = [
    { value: SCOPE_ALL, label: t("common.all"), count: allJobs(data) },
    {
      value: SCOPE_WITHOUT_RETRIES,
      label: t("jobPanel.scopeWithoutRetries"),
      count: jobsWithoutRetries(data),
      tone: data.failedCount > 0 ? "danger" : undefined,
    },
  ]
  return (
    <>
      <WidgetHeader
        title={title}
        sub={
          <>
            <span>{shownCount(t, data)}</span>
            {/* A panel scoped to one process names it here, once, not in every row. */}
            {scopedProcess && <span>{t("jobPanel.inProcess", { process: scopedProcess })}</span>}
          </>
        }
        actions={
          // Its one action is a hand-off: where the host hides it, the bar has no group.
          triage !== null && <HandOffButton action="assess" variant="toolbar" prompt={triage} />
        }
        freshness={<FreshnessStamp at={data.fetchedAt} />}
      />
      <Toolbar>
        <SegmentedControl
          ariaLabel={t("jobPanel.scopeLabel")}
          options={scopes}
          value={scope}
          onChange={onScope}
          busy={busy}
        />
      </Toolbar>
    </>
  )
}

/** The footer of the list on screen: "of ≥ n" where its total is a lower bound. */
function JobsFooter({ paged, data }: { paged: PagedViewData<unknown>; data: JobPanelData }) {
  const t = useT()
  const showing = useUiMessages().listFooter.showing
  const footer =
    data.totalCountAtLeast === true
      ? { ...paged, footerLabels: { ...paged.footerLabels, showing: atLeastShowing(showing) } }
      : paged
  return (
    <PagedListFooter
      paged={footer}
      noun={(total) => t("jobPanel.footerNoun", { count: total })}
      labels={footer.footerLabels}
    />
  )
}

/**
 * The jobs' route: its bar, its scope and the list. A Camunda 8 cluster's (`dialect`) pages by the
 * cursor its page names and writes nothing, so its retry is hidden (`engine_set_job_retries`
 * serves no cluster, even one that retries an incident). Its triage and a row's ticket draft hand
 * off as Camunda 7's do, a row's explanation not (`useJobHandOffs`).
 */
export function JobPanelWidget({
  data: initialData = null,
  dialect,
  ...route
}: JobsRoute & { data?: JobPanelData | null; dialect?: EngineDialect | undefined }) {
  const { ask, context } = useHandOff()
  const handOffs = useJobHandOffs(dialect)
  const go = useNav()
  const { engine, processDefinitionKey, onlyTenant } = route
  // The scope is the route's, part of the cockpit's place: a drill to the jobs without retries
  // checks it, and a click on the segment moves the cockpit to the other one (the same view in
  // another scope), so a page's address, its memo and Back keep the scope on screen.
  const failedOnly = route.failedOnly === true
  const scope: JobScope = failedOnly ? SCOPE_WITHOUT_RETRIES : SCOPE_ALL
  const onScope = (next: JobScope) =>
    go({
      type: "jobs",
      processDefinitionKey,
      onlyTenant,
      failedOnly: next === SCOPE_WITHOUT_RETRIES ? true : undefined,
    })
  // The handed-in page is its own scope's page 0: the other scope reads its own.
  const seed = (initialData?.filters.failedOnly === true) === failedOnly ? initialData : null
  const paged = useJobsList(seed, { engine, processDefinitionKey, onlyTenant, failedOnly })
  const t = useT()
  const data = paged.firstPage
  // The marks only bridge until the refetch; fresh page-0 data wins.
  const retry = useEngineAction<RetryArgs>({
    tool: "engine_set_job_retries",
    engine,
    target: (args) => args.jobId,
    resetOn: data,
  })

  // The engine in the title, as the overview and the incidents name it.
  const title = t("jobPanel.titleFor", { engine })
  if (!data) {
    // Loading or failed, the route keeps its title, the page's one heading.
    return (
      <WidgetShell header={<WidgetHeader title={title} />}>
        <ViewDataState
          loading={paged.loading}
          error={paged.error}
          onRetry={paged.retry}
          loadingText={t("common.loading")}
          emptyText={t("common.noData")}
        />
      </WidgetShell>
    )
  }

  const jobs = paged.items
  // The rows on screen answer the page's scope, which may still be the other segment's.
  const listsWithoutRetries = data.filters.failedOnly === true
  const columns = jobColumns(t, listsWithoutRetries, retry.allowed || handOffs.rows)
  // Two jobs of one activity in one instance add their short id (#838).
  const labelOf = jobRowLabels(t, jobs)

  return (
    <WidgetShell
      header={
        <JobsHeader
          data={data}
          title={title}
          scope={scope}
          onScope={onScope}
          busy={paged.refreshing}
          triage={
            handOffs.triage && jobs.some(failing(retry.done))
              ? ask(triageJobsHandOff(data, engine))
              : null
          }
        />
      }
    >
      {/* Described from what is on screen: in the cockpit the widget self-fetches,
          so only it knows the data. */}
      <HostModelContext content={context(describeJobPanel(data, engine, jobs.length))}>
        {null}
      </HostModelContext>

      {/* Jobs without retries come first: the feed sorts by retries. The
          rows are the inline head of the list (PagedRows, #396). */}
      <PagedRows paged={paged}>
        {jobs.length === 0 ? (
          <TableEmptyState>{t("jobPanel.noJobs")}</TableEmptyState>
        ) : (
          <ListTable
            ariaLabel={t("cockpit.section.jobs")}
            columns={columns}
            copyHint={t("jobPanel.copyHint")}
          >
            {jobs.map((job) => (
              <Fragment key={job.id}>
                <JobRow
                  job={job}
                  label={labelOf(job)}
                  retry={retry}
                  engineId={engine}
                  showProcess={!data.filters.processDefinitionKey}
                  showRetries={!listsWithoutRetries}
                  handOffs={handOffs.rows}
                  explain={handOffs.explain}
                  // Its instance shows the failure: the job has no view of its own.
                  onOpen={(row) =>
                    go({ type: "instance-detail", processInstanceId: row.processInstanceId })
                  }
                />
                <JobRetryError
                  error={retry.error(job.id)}
                  said={retry.errorSaid(job.id)}
                  columns={columns.length}
                />
              </Fragment>
            ))}
          </ListTable>
        )}
      </PagedRows>
      {/* Also under an empty list: a failed read of the other scope keeps the previous (empty)
          rows on screen, and its error and retry live in the footer. */}
      <JobsFooter paged={paged} data={data} />
    </WidgetShell>
  )
}
