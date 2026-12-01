import { CountFigure, formatCount, KpiGrid, KpiGridSkeleton, SectionState } from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { useConnectorT } from "../connector-messages.ts"
import { readNow } from "../data/connector-reads.ts"

/**
 * The queue now, in tiles: its open tickets and those waiting on the customer, each a neutral
 * figure as your server counts it, "—" where it does not know one, never a 0. One region named the
 * key figures, which a screen reader lists beside the panels; the read is the bar's.
 */
export function ConnectorKpiSection({ pageKey }: { readonly pageKey: string }) {
  const t = useConnectorT()
  const section = useSectionRead(["tickets-now", pageKey], (reader) => readNow(reader, pageKey))
  return (
    <section aria-label={t("kpi.title")}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={<KpiGridSkeleton cells={2} boxed />}
      >
        {(now) => (
          <KpiGrid
            boxed
            header={{ label: t("kpi.now") }}
            cells={[
              { label: t("kpi.open"), value: <CountFigure>{formatCount(now.open)}</CountFigure> },
              {
                label: t("kpi.waiting"),
                value: <CountFigure>{formatCount(now.waitingOnCustomer)}</CountFigure>,
              },
            ]}
          />
        )}
      </SectionState>
    </section>
  )
}
