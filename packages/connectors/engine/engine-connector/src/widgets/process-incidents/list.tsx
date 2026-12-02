import { useState } from "react"
import { GroupCard, SectionHeading, TableEmptyState } from "@miragon/pulse-ui"
import { ViewDataState, WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import type { EngineDialect, IncidentsByProcess, ProcessIncidentsData } from "../../view-models.js"
import { incidentPlaceOf } from "../lib/incident-place.js"
import { useNav } from "../navigation.js"
import { ActivitySummary, ActivityTitle } from "./activity-summary.js"
import { useDefinitionData, type DefinitionScope } from "./feed.js"
import type { IncidentTarget } from "./incident-table.js"
import { PagedIncidentTable } from "./paged-incident-table.js"
import { EmptyStateWithSiblings } from "./empty-state.js"
import { useT } from "../../messages/use-t.js"

/**
 * Where a Camunda 8 cluster's incidents show where this view could not group them per activity
 * (`activities` null: its counts per element were not read for the process alone): the process
 * flow's counts per element where it draws them (its diagram, and under Running every element,
 * those only older versions have too), else the incidents overview.
 */
function clusterNoteOf(data: ProcessIncidentsData) {
  const counted = data.elements !== undefined && data.elements !== null
  return counted && data.diagramDefinitionId !== null
    ? "procIncList.clusterNote"
    : "procIncList.clusterNoteUncounted"
}

/**
 * The list without a group: a process without open incidents (neutral, its siblings in the
 * incidents focus), or a Camunda 8 cluster's process with some it could not group (`activities`
 * null), which says where they show (`clusterNoteOf`).
 */
function NoIncidentsState({
  data,
  emptyVariant,
  onJumpTo,
}: {
  data: ProcessIncidentsData
  emptyVariant: "siblings" | "note"
  onJumpTo: (sibling: IncidentsByProcess) => void
}) {
  const t = useT()
  const processName = data.processDefinitionName ?? data.processDefinitionKey
  // A Camunda 8 cluster's incidents this view could not group per activity: where they are.
  if (data.activities === null && (data.incidentCount > 0 || data.incidentCountAtLeast === true)) {
    return <TableEmptyState>{t(clusterNoteOf(data))}</TableEmptyState>
  }
  if (emptyVariant === "siblings") {
    return (
      <EmptyStateWithSiblings
        processName={processName}
        siblings={data.siblingsWithIncidents}
        onJumpTo={onJumpTo}
      />
    )
  }
  // A process without a problem is neutral (`SITUATION_TONES`): the kit's empty note, never a
  // green dot or check.
  return <TableEmptyState>{t("procIncList.noIncidentsNote", { processName })}</TableEmptyState>
}

export function ActivityIncidentList({
  emptyVariant = "note",
  dialect,
  ...scope
}: DefinitionScope & {
  /** "note" is the kit's neutral empty note; "siblings" the explorative empty state of the incidents focus. */
  emptyVariant?: "siblings" | "note"
  /** The engine's dialect: where a row's incident opens (`incidentPlaceOf`). */
  dialect?: EngineDialect | undefined
}) {
  const t = useT()
  const go = useNav()
  const { data, loading, error, refetch } = useDefinitionData(scope)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  if (!data) {
    return (
      <WidgetShell>
        <ViewDataState
          loading={loading}
          error={error}
          loadingText={t("procIncList.loading")}
          emptyText={t("procIncList.noData")}
          onRetry={refetch}
          retryLabel={t("viewState.retry")}
        />
      </WidgetShell>
    )
  }

  function jumpToProcess({
    processDefinitionKey,
    tenantId,
    processDefinitionName,
  }: IncidentsByProcess) {
    go({
      type: "process-incidents",
      processDefinitionKey,
      ...(tenantId === undefined ? {} : { tenantId }),
      label: processDefinitionName ?? undefined,
    })
  }

  function analyzeIncident(target: IncidentTarget, activityName: string | null) {
    go(incidentPlaceOf({ ...target, activityName: target.label ?? activityName }, dialect))
  }

  function toggleExpanded(activityId: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(activityId)) next.delete(activityId)
      else next.add(activityId)
      return next
    })
  }

  const { activities } = data
  return (
    <WidgetShell>
      <section>
        {/* One group per affected activity: their count is the KPI tile's, said once (D6). */}
        <SectionHeading as="h2" title={t("procIncList.groupedHeading")} />
        {activities === null || activities.length === 0 ? (
          <NoIncidentsState data={data} emptyVariant={emptyVariant} onJumpTo={jumpToProcess} />
        ) : (
          activities.map((activity) => (
            <GroupCard
              key={activity.activityId}
              as="h3"
              expanded={expanded.has(activity.activityId)}
              onToggle={() => toggleExpanded(activity.activityId)}
              title={<ActivityTitle activity={activity} />}
              summary={(toggle) => <ActivitySummary activity={activity} toggle={toggle} />}
            >
              {/* Rows come from the paged per-activity feed (mounted on
                  expand), not the definition payload: the group reaches every
                  incident, not just the 200-row recency scan. The table owns
                  the rows' remedies, keyed on that feed. */}
              <PagedIncidentTable
                processDefinitionKey={data.processDefinitionKey}
                tenantId={data.tenantId}
                activityId={activity.activityId}
                engine={scope.engine}
                vendor={data.engineVendor}
                onAnalyze={(target) => analyzeIncident(target, activity.activityName)}
              />
            </GroupCard>
          ))
        )}
      </section>
    </WidgetShell>
  )
}
