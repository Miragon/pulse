import { HandOffButton, useViewData, ViewDataState } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_HISTORY_TIMELINE_DATA } from "../../tool-names.js"
import type { HistoryTimelineData } from "../../view-models.js"
import { NewestSteps, PagedHistoryView } from "../history-timeline.js"
import { useHandOff, useHandOffsShown, type HandOff } from "../lib/hand-off.js"
import { useT } from "../../messages/use-t.js"
import { isUnknownInstance, UnknownInstanceNote } from "./unknown-instance.js"

/** Walk ONE instance's activity history: where the token spent its time. */
function explainTimelineHandOff(
  instanceId: string,
  definitionId: string,
  engineId: string | undefined,
): HandOff {
  return {
    intent: "askAi.instance.explainTimeline",
    ids: { engine: engineId, processInstanceId: instanceId, processDefinitionId: definitionId },
  }
}

/**
 * A Camunda 8 cluster's instance's history, read when its tab first opens: the history route's
 * feed, the newest steps of its path (`NewestSteps`), since the history query that pages a Camunda
 * 7 engine's reads that engine alone.
 */
function NewestHistoryView({ instanceId, engine }: { instanceId: string; engine: string }) {
  const t = useT()
  // The history route's own key: the tab and the route read one answer.
  const view = useViewData<HistoryTimelineData>(
    null,
    ["engine:history-timeline", engine, instanceId],
    ENGINE_HISTORY_TIMELINE_DATA,
    { processInstanceId: instanceId, engine },
    true,
    { isRefusal: isUnknownInstance },
  )
  if (!view.data && isUnknownInstance(view.error)) {
    return <UnknownInstanceNote instanceId={instanceId} engine={engine} />
  }
  return view.data ? (
    <NewestSteps data={view.data} engine={engine} />
  ) : (
    <ViewDataState
      loading={view.loading}
      error={view.error}
      onRetry={view.refetch}
      errorTitle={t("historyTimeline.loadError")}
      loadingText={t("historyTimeline.loading")}
      emptyText={t("historyTimeline.noData")}
      retryLabel={t("viewState.retry")}
    />
  )
}

export function HistoryTab({
  instanceId,
  definitionId,
  definitionKey,
  engineId,
  incidentActivityIds,
  pages = true,
}: {
  instanceId: string
  definitionId: string
  /** Null for a bare id. */
  definitionKey: string | null
  engineId: string
  incidentActivityIds: readonly string[]
  /** Whether it pages the history query (Camunda 7's), else a cluster's newest steps. */
  pages?: boolean
}) {
  const { ask } = useHandOff()
  const handOffs = useHandOffsShown()
  return (
    <>
      {handOffs && (
        <div className="mb-2">
          <HandOffButton
            action="explainTimeline"
            prompt={ask(explainTimelineHandOff(instanceId, definitionId, engineId))}
          />
        </div>
      )}
      {/* Mounted on first tab activation: the lazy-load point. */}
      {pages ? (
        <PagedHistoryView
          processInstanceId={instanceId}
          processDefinitionKey={definitionKey}
          engine={engineId}
          incidentActivityIds={incidentActivityIds}
        />
      ) : (
        <NewestHistoryView instanceId={instanceId} engine={engineId} />
      )}
    </>
  )
}
