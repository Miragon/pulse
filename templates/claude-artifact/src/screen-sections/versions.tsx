import {
  CountFigure,
  DataTable,
  formatNumber,
  Panel,
  SectionState,
  StatusStrip,
  TableEmptyState,
  VersionChip,
  type DataTableColumn,
} from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { readScreen, type VersionRow } from "../data/process-screen.ts"
import { useT } from "../messages.ts"

/**
 * Every version of the process, the newest first, with its running instances and those with an
 * open incident now, as the web app's version picker counts them. `engine_get_screen`, shared
 * with the other sections.
 */
export function ScreenVersionsSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const section = useSectionRead(["screen", processKey], (reader) => readScreen(reader, processKey))
  const columns: DataTableColumn<VersionRow>[] = [
    {
      key: "version",
      label: t("screen.versions.version"),
      fill: true,
      cell: (row) => <VersionChip version={row.definition.version} />,
    },
    {
      key: "running",
      label: t("screen.running.count"),
      align: "right",
      cell: (row) => <span className="tabular-nums">{formatNumber(row.running)}</span>,
    },
    {
      key: "withIncident",
      label: t("kpi.withIncident"),
      align: "right",
      cell: (row) =>
        row.withIncident === 0 ? (
          <span className="tabular-nums">{formatNumber(0)}</span>
        ) : (
          <CountFigure situation="openIncident" label={t("kpi.withIncidentWhy")}>
            {formatNumber(row.withIncident)}
          </CountFigure>
        ),
    },
  ]
  return (
    <Panel title={t("screen.versions.title")}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <DataTable label={t("screen.versions.label")} columns={columns} skeletonRows={2} />
        }
      >
        {(screen) => (
          <DataTable
            label={t("screen.versions.label")}
            columns={columns}
            rows={screen.versions}
            rowKey={(row) => row.definition.id}
            empty={<TableEmptyState>{t("screen.versions.empty")}</TableEmptyState>}
          />
        )}
      </SectionState>
    </Panel>
  )
}

/**
 * What the server could not read beside the versions, as the web app's process screen says it
 * under its bar: the counts per element (the diagram and the tables by element then say so, never
 * 0) and the processes the shown version calls. Nothing while the screen reads or where it
 * fails, which its sections say.
 */
export function ScreenNotices({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const unread = useSectionRead(["screen", processKey], (reader) => readScreen(reader, processKey))
    .data?.unread
  if (unread === undefined) return null
  return (
    <>
      {unread.includes("statistics") && (
        <StatusStrip tone="warning" title={t("screen.statisticsUnread")} />
      )}
      {unread.includes("calledProcesses") && (
        <StatusStrip tone="warning" title={t("screen.callsUnread")} />
      )}
    </>
  )
}
