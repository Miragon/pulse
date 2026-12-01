import { formatCount } from "@miragon/pulse-ui"
import type { HistoryTimelineData } from "../view-models.js"
import { useT } from "../messages/use-t.js"

/**
 * How many of a Camunda 8 cluster's steps its history shows (`newestSteps`): every one, else the
 * newest of all its path holds, the total a lower bound (`≥ n`) where the cluster cut the path. A
 * line under the table, where Camunda 7's history pages with Load more.
 */
export function NewestStepsNote({
  data,
}: {
  data: Pick<HistoryTimelineData, "activities" | "totalActivities" | "totalActivitiesAtLeast">
}) {
  const t = useT()
  const { activities, totalActivities } = data
  const atLeast = data.totalActivitiesAtLeast === true
  const total = formatCount(atLeast ? { atLeast: totalActivities } : totalActivities)
  const words =
    activities.length >= totalActivities && !atLeast
      ? t("historyTimeline.allSteps", { count: total })
      : t("historyTimeline.newestSteps", { shown: formatCount(activities.length), total })
  return <p className="text-muted-foreground text-small tabular-nums">{words}</p>
}
