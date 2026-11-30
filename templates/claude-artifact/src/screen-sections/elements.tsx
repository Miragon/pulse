import {
  CountFigure,
  DataTable,
  formatCount,
  ICON_STROKE,
  NamedId,
  Panel,
  SectionState,
  TableEmptyState,
  type DataTableColumn,
} from "@miragon/pulse-ui"
import { readBpmnNames } from "@miragon/pulse-ui/bpmn"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { CircleHelp } from "lucide-react"
import {
  countsPerElementRead,
  elementIncidentsOf,
  ownIncidentsOf,
  readScreen,
  readScreenDiagram,
  runningCountOf,
  runningOf,
  type ElementBadge,
  type ProcessScreen,
} from "../data/process-screen.ts"
import { useT, type MessageKey } from "../messages.ts"
import { rowAnchor } from "../sections/anchors.ts"

/**
 * The shown version's screen, for a table by element: its rows from the screen, the elements'
 * names from its diagram once that has read (until then, or where it fails, the ids alone).
 */
function useElements(processKey: string) {
  const section = useSectionRead(["screen", processKey], (reader) => readScreen(reader, processKey))
  const xml = useSectionRead(["diagram", processKey], (reader) =>
    readScreenDiagram(reader, processKey),
  ).data?.xml
  const names = xml ? readBpmnNames(xml).elements : {}
  const nameOf = (elementId: string) => names[elementId] ?? null
  return { section, nameOf, version: section.data?.selected?.version }
}

/**
 * What a table by element shows without rows: its `empty` words where the server read the counts
 * per element, else that they were not read, with a sign of a count unknown, never the empty
 * table's.
 */
function EmptyRows({
  screen,
  empty,
}: {
  readonly screen: ProcessScreen
  readonly empty: MessageKey
}) {
  const t = useT()
  if (countsPerElementRead(screen)) return <TableEmptyState>{t(empty)}</TableEmptyState>
  return (
    <TableEmptyState icon={<CircleHelp strokeWidth={ICON_STROKE} />}>
      {t("screen.elements.unread")}
    </TableEmptyState>
  )
}

/** The version a table's numbers count, as its panel's hint names it. */
function scopeOf(version: number | undefined, t: ReturnType<typeof useT>): string | undefined {
  return version === undefined ? undefined : t("screen.version", { version })
}

/**
 * The open root incidents of the shown version by the element they were raised at, as the web
 * app's process screen badges them; under them, what each call activity waits on in the instances
 * it called, which counts as incidents of the called process, never here. Where the engine left an
 * element undivided, its own are unknown ("—", or a lower bound) and its line says its incidents
 * together. `engine_get_screen`, shared with the other sections; the names from the diagram's XML.
 */
export function ScreenIncidentsSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const { section, nameOf, version } = useElements(processKey)
  const columns: DataTableColumn<ElementBadge>[] = [
    {
      key: "element",
      label: t("screen.incidents.element"),
      fill: true,
      cell: (row) => (
        <span id={rowAnchor("incidents", row.elementId)} tabIndex={-1}>
          <NamedId name={nameOf(row.elementId)} id={row.elementId} />
        </span>
      ),
    },
    {
      key: "count",
      label: t("incidents.count"),
      align: "right",
      cell: (row) => (
        <CountFigure situation="openIncident" label={t("incidents.why")}>
          {formatCount(ownIncidentsOf(row))}
        </CountFigure>
      ),
    },
  ]
  return (
    <Panel id="incidents" title={t("screen.incidents.title")} hint={scopeOf(version, t)}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <DataTable label={t("screen.incidents.label")} columns={columns} skeletonRows={3} />
        }
      >
        {(screen) => {
          const { own, called } = elementIncidentsOf(screen)
          return (
            <div className="flex flex-col gap-3">
              <DataTable
                label={t("screen.incidents.label")}
                columns={columns}
                rows={own}
                rowKey={(row) => row.elementId}
                empty={<EmptyRows screen={screen} empty="screen.incidents.empty" />}
              />
              {called.map((row) => (
                <p
                  key={row.elementId}
                  id={rowAnchor("calledIncidents", row.elementId)}
                  tabIndex={-1}
                  className="text-muted-foreground m-0"
                >
                  {t(row.undivided ? "incidents.together" : "incidents.called", {
                    activity: nameOf(row.elementId) ?? row.elementId,
                    count: formatCount(
                      row.undivided ? row.incidents : row.incidentsInCalledInstances,
                    ),
                  })}
                </p>
              ))}
            </div>
          )
        }}
      </SectionState>
    </Panel>
  )
}

/**
 * The running instances of the shown version by the element they wait at, as the web app's process
 * screen badges them, a lower bound where the engine left an element undivided. `engine_get_screen`,
 * shared with the other sections; the names from the diagram's XML.
 */
export function ScreenRunningSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const { section, nameOf, version } = useElements(processKey)
  const columns: DataTableColumn<ElementBadge>[] = [
    {
      key: "element",
      label: t("screen.incidents.element"),
      fill: true,
      cell: (row) => (
        <span id={rowAnchor("running", row.elementId)} tabIndex={-1}>
          <NamedId name={nameOf(row.elementId)} id={row.elementId} />
        </span>
      ),
    },
    {
      key: "count",
      label: t("screen.running.count"),
      align: "right",
      cell: (row) => <span className="tabular-nums">{formatCount(runningCountOf(row))}</span>,
    },
  ]
  return (
    <Panel id="running" title={t("screen.running.title")} hint={scopeOf(version, t)}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <DataTable label={t("screen.running.label")} columns={columns} skeletonRows={3} />
        }
      >
        {(screen) => (
          <DataTable
            label={t("screen.running.label")}
            columns={columns}
            rows={runningOf(screen)}
            rowKey={(row) => row.elementId}
            empty={<EmptyRows screen={screen} empty="screen.running.empty" />}
          />
        )}
      </SectionState>
    </Panel>
  )
}
