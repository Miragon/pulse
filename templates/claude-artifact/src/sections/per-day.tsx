import {
  BarChart,
  chartPointsOf,
  chartSkeletonHeight,
  type ChartSeries,
  Facts,
  formatDate,
  formatDuration,
  formatNumber,
  Panel,
  SectionState,
  Skeleton,
  TableEmptyState,
} from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { historyCutOf, readStats, type ProcessStats } from "../data/process-dashboard.ts"
import { useT } from "../messages.ts"

/** The chart's series, which its skeleton's room counts too: a legend of two, then the plot. */
const perDaySeries = (t: ReturnType<typeof useT>): ChartSeries[] => [
  { key: "started", label: t("perDay.started") },
  { key: "ended", label: t("perDay.ended") },
]

/**
 * The chart's points, one per day, the oldest first: each count through the kit's
 * `chartValueOf`, so a day the server does not know shows as the kit shows unknown, never a 0.
 */
const perDayPoints = (stats: ProcessStats) =>
  chartPointsOf(stats.buckets, {
    key: (day) => day.start,
    label: (day) => formatDate(day.start),
    values: (day) => ({ started: day.started, ended: day.ended }),
  })

/** No instance started or ended on any day of the chart: every count a known 0, none unknown. */
const isQuiet = (stats: ProcessStats) =>
  stats.buckets.every((day) => day.started === 0 && day.ended === 0)

/**
 * Whose durations the median and P90 are: of the instances that ended in the chart's days, or
 * since the day the engine keeps their history from, where that is later; none where unknown.
 */
function durationScope(stats: ProcessStats, t: ReturnType<typeof useT>): string {
  const { durations } = stats
  if (durations === null) return t("perDay.durationUnknown")
  const count = formatNumber(durations.ended)
  if (Date.parse(durations.from) > Date.parse(stats.range.from)) {
    return t("perDay.durationSince", { count, date: formatDate(durations.from) })
  }
  return t("perDay.durationScope", { count })
}

/**
 * Started and ended per day over the last 14 days, each day in the viewer's time zone, and the
 * median and P90 duration of the instances that ended in them: `engine_process_stats` per day,
 * shared with the tiles. A day the engine may have removed history of counts at least, and the
 * section says from when it keeps it.
 */
export function PerDaySection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const section = useSectionRead(["stats", processKey], (reader) => readStats(reader, processKey))
  const series = perDaySeries(t)
  return (
    <Panel title={t("perDay.title")} hint={`${t("perDay.scope")}, ${t("scope.allVersions")}`}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <Skeleton className="w-full" style={{ height: chartSkeletonHeight({ series }) }} />
        }
        isEmpty={isQuiet}
        empty={<TableEmptyState>{t("perDay.empty")}</TableEmptyState>}
      >
        {(stats) => {
          const cut = historyCutOf(stats)
          return (
            <div className="flex flex-col gap-4">
              {stats.history.recorded === false && (
                <p className="text-muted-foreground m-0">{t("perDay.noHistory")}</p>
              )}
              {cut !== null && (
                <p className="text-muted-foreground m-0">
                  {t("perDay.historyCut", { date: formatDate(cut.toISOString()) })}
                </p>
              )}
              <BarChart
                label={t("perDay.chart")}
                categoryLabel={t("perDay.day")}
                series={series}
                points={perDayPoints(stats)}
              />
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground m-0">{durationScope(stats, t)}</p>
                <Facts
                  facts={[
                    {
                      label: t("perDay.median"),
                      value: formatDuration(stats.durations?.medianMs ?? null),
                    },
                    {
                      label: t("perDay.p90"),
                      value: formatDuration(stats.durations?.p90Ms ?? null),
                    },
                  ]}
                />
              </div>
            </div>
          )
        }}
      </SectionState>
    </Panel>
  )
}
