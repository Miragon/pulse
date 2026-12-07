import { formatCount, formatNumber, KpiGrid, type KpiCell } from "@miragon/pulse-ui"
import { ViewDataState, WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import type { ProcessIncidentsData } from "../../view-models.js"
import { AlarmCount } from "../lib/alarm-count.js"
import { useNav, type OnNavigate } from "../navigation.js"
import { useT, type T } from "../../messages/use-t.js"
import { affectedActivitiesOf, diagramActivityFraction } from "./activity-scope.js"
import { listsOf, useDefinitionData, type DefinitionScope } from "./feed.js"

/**
 * The diagram's affected activities, one tile and no denominator (D6, D12); the activities only
 * older versions have are named under it, never folded in, on a Camunda 8 cluster as counted from
 * its counts per element. Without the diagram the tile is the count over every version, "—" where
 * unknown.
 */
function activitiesCellOf(data: ProcessIncidentsData, t: T): KpiCell {
  const label = t("engineHealth.kpiAffectedActivities")
  const fraction = diagramActivityFraction(data)
  if (fraction === null) return { label, value: formatNumber(affectedActivitiesOf(data)) }
  return {
    label,
    value: formatNumber(fraction.affected),
    trend:
      fraction.olderVersionsOnly > 0
        ? t("procIncKpi.olderVersionsOnly", { count: formatNumber(fraction.olderVersionsOnly) })
        : undefined,
  }
}

/**
 * The jobs without retries: a drill to them in the jobs view where counted, a lower bound (`≥ n`)
 * where a Camunda 8 cluster stopped counting; "—" where unread, and nothing to open.
 */
function failedJobsCellOf(data: ProcessIncidentsData, t: T, go: OnNavigate): KpiCell {
  const label = t("procIncKpi.failedJobs")
  const { failedJobs } = data
  if (failedJobs === null) return { label, value: formatNumber(failedJobs) }
  const title = data.processDefinitionName ?? data.processDefinitionKey
  return {
    label,
    value: (
      <AlarmCount alarm={failedJobs > 0 && "jobsWithoutRetries"}>
        {formatCount(data.failedJobsAtLeast ? { atLeast: failedJobs } : failedJobs)}
      </AlarmCount>
    ),
    // The drill shows what the cell counts: this process's jobs without retries.
    onClick: () => go({ type: "jobs", ...listsOf(data), failedOnly: true }),
    actionHint: t("procIncKpi.failedJobsAria", { name: title }),
  }
}

export function ProcessDefinitionKpi(scope: DefinitionScope) {
  const t = useT()
  const go = useNav()
  const { data, loading, error, refetch } = useDefinitionData(scope)

  if (!data) {
    return (
      <WidgetShell>
        <ViewDataState
          loading={loading}
          error={error}
          loadingText={t("procIncKpi.loading")}
          emptyText={t("procIncKpi.noData")}
          onRetry={refetch}
          retryLabel={t("viewState.retry")}
        />
      </WidgetShell>
    )
  }

  const title = data.processDefinitionName ?? data.processDefinitionKey
  const { incidentCount } = data

  // #322 U14: counts stay neutral, never a green or red digit or a tinted tile; open incidents and
  // jobs without retries alarm by their icon and words. A cluster's count may be a lower bound.
  const cells: KpiCell[] = [
    {
      label: t("procIncKpi.running"),
      value: formatNumber(data.runningInstances),
      onClick: () => go({ type: "process-instances", ...listsOf(data) }),
      // WCAG 2.5.3: named by its visible label and value.
      actionHint: t("procIncKpi.runningAria", { name: title }),
    },
    {
      label: t("procIncKpi.openIncidents"),
      value: (
        <AlarmCount alarm={incidentCount > 0 && "openIncidents"}>
          {formatCount(data.incidentCountAtLeast ? { atLeast: incidentCount } : incidentCount)}
        </AlarmCount>
      ),
    },
    failedJobsCellOf(data, t, go),
    activitiesCellOf(data, t),
  ]

  // No header of its own: the bar above names the process and the version scope of its counts.
  return (
    <WidgetShell>
      <KpiGrid boxed ariaLabel={t("procIncKpi.overview")} cells={cells} />
    </WidgetShell>
  )
}
