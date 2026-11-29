import type { ReactNode } from "react"
import {
  CountFigure,
  formatNumber,
  KpiGrid,
  KpiGridSkeleton,
  SectionState,
  type KpiCell,
} from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { readScreen, shownVersionOf } from "../data/process-screen.ts"
import { useT } from "../messages.ts"

/**
 * A count as a tile's figure: neutral, and where an open incident alarms, with its situation's
 * icon of its own shape and its words, never a colour.
 */
function figure(count: number, alarm?: string): ReactNode {
  const text = formatNumber(count)
  if (alarm === undefined || count === 0) return <CountFigure>{text}</CountFigure>
  return (
    <CountFigure situation="openIncident" label={alarm}>
      {text}
    </CountFigure>
  )
}

/** The running instances and those with an open incident, as two tiles. */
function cellsOf(
  counts: { readonly running: number; readonly withIncident: number },
  t: ReturnType<typeof useT>,
): KpiCell[] {
  return [
    { label: t("kpi.running"), value: figure(counts.running) },
    {
      label: t("kpi.withIncident"),
      value: figure(counts.withIncident, t("kpi.withIncidentWhy")),
    },
  ]
}

/** The groups side by side from `lg`, where older versions run beside the shown one. */
function Groups({ children }: { readonly children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{children}</div>
}

/**
 * The tiles: what the shown version holds now, its running instances and those with an open
 * incident, and, where older versions still run beside the newest, what they hold together, each
 * group's header naming its version scope, as the web app's version picker and its notice of older
 * versions count them. In one region named the key figures. One call, shared with the other
 * sections: `engine_get_screen`.
 */
export function ScreenKpiSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const section = useSectionRead(["screen", processKey], (reader) => readScreen(reader, processKey))
  return (
    <section aria-label={t("kpi.title")}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <Groups>
            <KpiGridSkeleton cells={2} boxed />
          </Groups>
        }
      >
        {(screen) => {
          const shown = shownVersionOf(screen)
          const [older] = screen.notices
          return (
            <Groups>
              {shown && (
                <KpiGrid
                  boxed
                  header={{
                    label: t("kpi.now"),
                    badge: t("screen.version", { version: shown.definition.version }),
                  }}
                  cells={cellsOf(shown, t)}
                />
              )}
              {older && (
                <KpiGrid
                  boxed
                  header={{ label: t("kpi.now"), badge: t("screen.kpi.older") }}
                  cells={cellsOf(older, t)}
                />
              )}
            </Groups>
          )
        }}
      </SectionState>
    </section>
  )
}
