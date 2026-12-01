import {
  BarChart,
  chartSkeletonHeight,
  type ChartSeries,
  Panel,
  SectionState,
  Skeleton,
  TableEmptyState,
} from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { useConnectorT } from "../connector-messages.ts"
import { isQuiet, perDayPoints, readPerDay } from "../data/connector-reads.ts"

/** The chart's series, which its skeleton's room counts too: a legend of two, then the plot. */
const perDaySeries = (t: ReturnType<typeof useConnectorT>): ChartSeries[] => [
  { key: "opened", label: t("perDay.opened") },
  { key: "solved", label: t("perDay.solved") },
]

/**
 * The tickets opened and solved on each of the last 14 days, on the ramp's two series, with the
 * chart's table behind it for a screen reader: each count as your server sent it, a day it does
 * not know unknown on the plot, in the tooltip ("—") and in the table, never a 0. Its own read of
 * the call the key figures share, checked by its own schema, so an answer whose days the page
 * cannot read fails this section alone.
 */
export function ConnectorPerDaySection({ pageKey }: { readonly pageKey: string }) {
  const t = useConnectorT()
  const section = useSectionRead(["tickets-per-day", pageKey], (reader) =>
    readPerDay(reader, pageKey),
  )
  const series = perDaySeries(t)
  return (
    <Panel title={t("perDay.title")} hint={t("perDay.scope")}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <Skeleton className="w-full" style={{ height: chartSkeletonHeight({ series }) }} />
        }
        isEmpty={isQuiet}
        empty={<TableEmptyState>{t("perDay.empty")}</TableEmptyState>}
      >
        {(answer) => (
          <BarChart
            label={t("perDay.chart")}
            categoryLabel={t("perDay.day")}
            series={series}
            points={perDayPoints(answer)}
          />
        )}
      </SectionState>
    </Panel>
  )
}
