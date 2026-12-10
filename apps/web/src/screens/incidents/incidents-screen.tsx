import type { KeyboardEvent } from "react"
import {
  IncidentsByCause,
  namesCause,
  OutsideAnyProcessNotice,
  type InboxSlots,
} from "@miragon/pulse-blocks"
import type { CauseListsData, CauseListsGroupData } from "@miragon/pulse-screens"
import { EmptyState, FreshnessStamp, Icon, WidgetHeader } from "@miragon/pulse-ui"
import { isSessionEnded, ViewDataState, WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import { TriangleAlert } from "lucide-react"
import { useT } from "../../messages/index.js"
import type { Navigate } from "../../router/page-link.js"
import { incidentsUrlOf, type IncidentsFilter } from "../../router/incidents-address.js"
import { EngineFailure } from "../engine-failure.js"
import { ScreenActions } from "../screen-chrome.js"
import { useWide } from "../use-wide.js"
import { CauseActions } from "./cause-actions.js"
import { CauseView } from "./cause-view.js"
import { CauseBar, IncidentFilterBar, lastChipOf } from "./incident-filter-bar.js"
import type { EngineCauses } from "./incident-reads.js"
import { type IncidentScreenReads, useIncidentScreenReads } from "./incident-screen-reads.js"
import type { EngineOutside } from "./incident-side-reads.js"
import { useIncidentSlots } from "./incident-slots.js"

/** Where the screen goes: a filter in its entry, a subject in a new one. */
export interface IncidentsMoves {
  /** A filter, a search, a chip, Show older: the page names its entry anew, the focus kept. */
  readonly refine: (filter: IncidentsFilter) => void
  /** A process picked: a new entry of the page's history, the focus kept at the control. */
  readonly pick: (filter: IncidentsFilter) => void
  /**
   * An engine picked, none for every engine: a new entry at that scope's address with the filter
   * as it is, the focus kept at the control.
   */
  readonly scope: (filter: IncidentsFilter, engine: string | undefined) => void
  /** A cause, a process alone, a way on: a new entry, the focus on the new heading. */
  readonly open: (filter: IncidentsFilter) => void
}

/** The names of the elements read: a cause's element by its name where its diagram gave one. */
type Names = (cause: CauseListsGroupData) => string | undefined

/** An element by its name where a cause at it read its diagram, else by its id. */
function nameAt(causes: CauseListsData, elementId: string, names: Names): string {
  const at = causes.groups.find((group) => group.elementId === elementId)
  return (at === undefined ? undefined : names(at)) ?? elementId
}

/** The element of the cause the filter names, by its name or its id; none where it names none. */
function causeElementOf(
  causes: CauseListsData,
  filter: IncidentsFilter,
  names: Names,
): string | undefined {
  const { elementId } = filter
  return namesCause(filter) && elementId !== undefined
    ? nameAt(causes, elementId, names)
    : undefined
}

/**
 * Escape clears the last chip a drill set (a time, a message, an element), from anywhere on the
 * screen but a field the reader types or picks in and a popover that is open, which Escape closes
 * first; nothing in a cause's own view, whose element, type and message are its address.
 */
function escapeClears(filter: IncidentsFilter, refine: (filter: IncidentsFilter) => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const last = lastChipOf(filter)
    if (event.key !== "Escape" || last === undefined || namesCause(filter)) return
    const { target } = event
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return
    if (document.querySelector(":popover-open, dialog[open]") !== null) return
    refine({ ...filter, [last]: undefined })
  }
}

/**
 * Under the bar: a strip per engine that could not be read (refused, unreachable, a cluster the
 * page cannot read as set up), in the kit's words, Try again reading that engine alone where a
 * retry may change it; then each Camunda 7 engine's incidents outside any process.
 */
function Strips({
  reads,
  outside,
}: {
  readonly reads: readonly EngineCauses[]
  readonly outside: readonly EngineOutside[]
}) {
  const t = useT()
  return (
    <>
      {reads.map(({ engine, error, list, retry }) =>
        error === null ? null : (
          <EngineFailure
            key={engine}
            engine={engine}
            error={error}
            title={t("screen.incidents.failed", { engine })}
            stale={list !== undefined}
            onRetry={retry}
          />
        ),
      )}
      {outside.map(({ engine, outside: counted }) => (
        <OutsideAnyProcessNotice key={engine} engine={engine} outside={counted} />
      ))}
    </>
  )
}

/** The words while the view reads: of every engine, or of the one it is narrowed to. */
const loadingWords = (t: ReturnType<typeof useT>, scope: string | undefined): string =>
  scope === undefined
    ? t("screen.incidents.loading")
    : t("screen.incidents.loadingOn", { engine: scope })

/** The failure of an engine's read that is a page's ended session, which the frame says. */
const endedOf = (reads: readonly EngineCauses[]): Error | null =>
  reads.find(({ error }) => error !== null && isSessionEnded(error))?.error ?? null

/**
 * Where no engine answered: still reading (its skeleton after 400 ms, its words at once), the
 * engine list that failed, the quiet line of a page whose session ended (the frame's notice says
 * it), else that no engine could be read, each engine's strip above saying why; never that no
 * incident is open. Narrowed to one engine (`scope`), its strip above is the view's one state.
 */
function Unread({
  read,
  scope,
}: {
  readonly read: IncidentScreenReads
  readonly scope: string | undefined
}) {
  const t = useT()
  const { list } = read
  const loading = (!read.ready || read.reading.length > 0) && list.error === null
  const error = list.error ?? endedOf(read.reads)
  if (loading || error !== null) {
    return (
      <ViewDataState
        loading={loading}
        error={error}
        onRetry={read.refetch}
        emptyText=""
        loadingText={loadingWords(t, scope)}
        errorTitle={t(
          list.error === null ? "screen.incidents.unread" : "screen.incidents.listFailed",
        )}
        retryLabel={t("action.tryAgain")}
      />
    )
  }
  return scope === undefined ? (
    <EmptyState
      titleAs="h2"
      title={t("screen.incidents.unread")}
      description={t("screen.incidents.unreadHint")}
    />
  ) : null
}

/**
 * The list of causes, or a cause's incidents where the filter names one, each naming the engines
 * still reading.
 */
function Body({
  read,
  filter,
  slots,
  moves,
}: {
  readonly read: IncidentScreenReads
  readonly filter: IncidentsFilter
  readonly slots: InboxSlots
  readonly moves: IncidentsMoves
}) {
  const { causes, lists, reading, names, scope } = read
  if (namesCause(filter)) {
    return (
      <CauseView
        key={incidentsUrlOf(filter, scope)}
        filter={filter}
        firsts={lists}
        causes={causes}
        reading={reading}
        elementName={causeElementOf(causes, filter, names)}
        slots={slots}
      />
    )
  }
  return (
    <IncidentsByCause
      causes={causes}
      filter={filter}
      reading={reading}
      elementName={names}
      onOlder={(before) => {
        moves.refine({ ...filter, before })
      }}
      onClear={() => {
        moves.refine({})
      }}
      slots={slots}
    />
  )
}

/**
 * The list's title: Incidents across engines, the engine's incidents narrowed to one, as the
 * engine's other sections title theirs.
 */
const listTitle = (t: ReturnType<typeof useT>, scope: string | undefined): string =>
  scope === undefined
    ? t("screen.incidents.title")
    : t("screen.incidents.titleOn", { engine: scope })

/**
 * The bar: Incidents as the h1 (the engine's narrowed to one; the element's name for a cause, the
 * engine its fact there), the Refresh (every engine again) and Copy link once the engine list
 * answered, narrowed to one engine its web app once the engine answered, when the numbers were read
 * (the oldest answer); across engines no engine's web app.
 */
function Bar({
  read,
  filter,
}: {
  readonly read: IncidentScreenReads
  readonly filter: IncidentsFilter
}) {
  const t = useT()
  const { causes, names } = read
  const element = causeElementOf(causes, filter, names)
  return (
    <WidgetHeader
      title={element ?? listTitle(t, read.scope)}
      sub={element === undefined ? undefined : read.scope}
      icon={<Icon icon={TriangleAlert} />}
      actions={
        read.ready && (
          <ScreenActions
            refreshing={read.refreshing && read.lists.length > 0}
            onRefresh={read.refetch}
            webApp={read.webApp}
          />
        )
      }
      freshness={<FreshnessStamp at={causes.asOf ?? undefined} />}
    />
  )
}

/**
 * Under the strips: a cause's search and ways on, else the filter bar, from the first answer of an
 * engine on, so a filter whose read runs keeps the control that set it and its focus.
 */
function Filters({
  read,
  filter,
  moves,
  navigate,
}: {
  readonly read: IncidentScreenReads
  readonly filter: IncidentsFilter
  readonly moves: IncidentsMoves
  readonly navigate: Navigate
}) {
  const { causes, answered, names } = read
  if (!answered) return null
  if (namesCause(filter)) {
    return (
      <CauseBar filter={filter} onFilter={moves.refine}>
        <CauseActions filter={filter} causes={causes} navigate={navigate} />
      </CauseBar>
    )
  }
  return (
    <IncidentFilterBar
      filter={filter}
      scope={{
        ...(read.scope === undefined ? {} : { engine: read.scope }),
        engines: read.offered,
        onEngine: (engine) => {
          moves.scope(filter, engine)
        },
      }}
      causes={causes}
      elementName={(elementId) => nameAt(causes, elementId, names)}
      onFilter={moves.refine}
      onProcess={moves.pick}
    />
  )
}

/**
 * The web app's incident screen (#671, D10's point 11), over every engine at `/app/incidents` or
 * narrowed to one at the engine's incidents (`engine`, S7b): each engine's open root incidents by
 * process and cause (`IncidentsByCause`), Camunda 7's and Camunda 8's alike, each engine read in
 * its own lane and merged in the browser (counts only, never a rate), or, where the address names
 * a cause's element, type and message, its incidents (`CauseIncidents`). Its bar (`Bar`, narrowed
 * to an engine its web app too), under it a strip per engine that could not be read, Try again
 * reading it alone where a retry may change it, each Camunda 7 engine's incidents outside any
 * process, and the filter bar (the engine, a process, a type, the search, a drill's chips, the
 * counts' legend), a cause's bar its search and ways on. An engine still reading is named in a quiet line and its rows join when it answers; no
 * engine is ever 0 for unknown. A read older than 60 s runs again when the reader comes back, and
 * nothing polls. It writes nothing.
 */
export function IncidentsScreen({
  engine,
  filter,
  navigate,
  moves,
}: {
  readonly engine?: string
  readonly filter: IncidentsFilter
  readonly navigate: Navigate
  readonly moves: IncidentsMoves
}) {
  const wide = useWide()
  const read = useIncidentScreenReads(filter, engine)
  const slots = useIncidentSlots(navigate, moves.open, filter, engine)
  return (
    <main
      data-slot="incidents-screen"
      className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1"
      onKeyDown={escapeClears(filter, moves.refine)}
    >
      <WidgetShell
        fill={wide}
        header={
          <>
            <Bar read={read} filter={filter} />
            <Strips reads={read.reads} outside={read.outside} />
            <Filters read={read} filter={filter} moves={moves} navigate={navigate} />
          </>
        }
      >
        {read.lists.length === 0 ? (
          <Unread read={read} scope={engine} />
        ) : (
          <div
            className="flex min-h-0 min-w-0 flex-1 flex-col"
            aria-busy={read.refreshing || read.reading.length > 0 || undefined}
          >
            <Body read={read} filter={filter} slots={slots} moves={moves} />
          </div>
        )}
      </WidgetShell>
    </main>
  )
}
