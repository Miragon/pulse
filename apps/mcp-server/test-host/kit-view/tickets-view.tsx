import {
  BarChart,
  Button,
  chartPointsOf,
  formatDate,
  WidgetHeader,
  type ChartSeries,
} from "@miragon/pulse-ui"
import { useViewData, ViewDataState, type ViewProps } from "@miragon/pulse-widget-shell/widgets"
import { KIT_VIEW_READ } from "../engines.js"

/** What the view tool and its read answer: a desk's tickets opened per day, as the server sent them. */
export interface TicketsData {
  desk: string
  days: readonly { day: string; opened: unknown }[]
}

const SERIES: ChartSeries[] = [{ key: "opened", label: "Opened" }]

/**
 * A customer's view on the kit (kit-view.spec.ts), as docs/kit/views.md describes one: the view
 * tool's `structuredContent` arrives as `data` and seeds the read, Refresh calls the server's read
 * tool (no view of its own) through the host, and loading, failure and no data go through
 * `ViewDataState`.
 */
export function TicketsView({ data }: ViewProps<TicketsData>) {
  const read = useViewData<TicketsData>(
    data,
    ["desk-tickets", data.desk],
    KIT_VIEW_READ,
    { desk: data.desk },
    true,
  )
  const answer = read.data
  return (
    <>
      <WidgetHeader
        title={`Tickets of ${data.desk}`}
        actions={
          <Button variant="toolbar" size="sm" onClick={read.refetch}>
            Refresh
          </Button>
        }
      />
      <ViewDataState
        loading={read.loading}
        error={read.error}
        onRetry={read.refetch}
        emptyText="No tickets yet"
        refreshing={read.isFetching && answer !== null}
      >
        {answer !== null && answer.days.length > 0 && (
          <BarChart
            label="Tickets opened per day"
            categoryLabel="Day"
            series={SERIES}
            points={chartPointsOf(answer.days, {
              key: (row) => row.day,
              label: (row) => formatDate(row.day),
              values: (row) => ({ opened: row.opened }),
            })}
          />
        )}
      </ViewDataState>
    </>
  )
}
