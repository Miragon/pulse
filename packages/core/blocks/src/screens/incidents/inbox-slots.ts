import type {
  CauseIncidentData,
  CauseListsGroupData,
  CauseListsProcessData,
  ScreenTarget,
} from "@miragon/pulse-screens"
import type { ComponentType, ReactNode } from "react"
import type {
  ScreenCopy,
  ScreenEmptyAction,
  ScreenIdProps,
  ScreenOpenHow,
  ScreenTableColumn,
  ScreenTableSlot,
} from "../slots.js"

/** A group of the surface's grouped table: its head, its rows and the foot after them. */
export interface InboxTableGroup<Row> {
  /** Stable and unique in the table. */
  readonly key: string
  /** What the group's head shows: a row that opens nothing and takes no focus. */
  readonly head: ReactNode
  readonly rows: readonly Row[]
  /** What follows the group's rows across the columns, a row that opens nothing. */
  readonly foot?: ReactNode
}

/**
 * The props of the surface's grouped table: the block owns the columns, the cells, the heads, the
 * feet and the words, the surface its rows' convention (a click or Enter opens a row, Ctrl or Cmd
 * with C copies it) and its fit.
 */
export interface InboxGroupedTableProps<Row> {
  /** The table's name on its screen, stable across languages. */
  readonly name: string
  /** Names the table and its scroll region. */
  readonly label: string
  readonly columns: readonly ScreenTableColumn<Row>[]
  readonly groups: readonly InboxTableGroup<Row>[]
  readonly rowKey: (row: Row) => string
  /** Opens a row: a click on it or Enter, Ctrl or Cmd held beside the view. */
  readonly onOpen: (row: Row, how: ScreenOpenHow) => void
  /** The address of what a row opens, where the surface has addresses. */
  readonly linkOf?: (row: Row) => string
  /** The accessible name of a row, its group's name in it. */
  readonly rowLabel: (row: Row) => string
  /** What a row's copy puts on the clipboard: no id, so `copyHint` says what it is. */
  readonly copyOf: (row: Row) => ScreenCopy
  /** What a screen reader hears after a row's name: what Enter opens and what its copy holds. */
  readonly copyHint: string
  /** What the table says without a group. */
  readonly empty: string
  /** What the empty state offers beside its words, where a filter left no group. */
  readonly emptyAction?: ScreenEmptyAction
}

/**
 * The surface's grouped table: pulse-ui's `GroupedDataTable` with a `DataTableRow` per row, or a
 * page's `GroupedListTable` of widget-shell with a `ListRow` per row.
 */
export type InboxGroupedTableSlot = <Row>(props: InboxGroupedTableProps<Row>) => ReactNode

/** A cause's incident and the engine it was read on, a row of `CauseIncidents`. */
export interface CauseIncidentRow {
  readonly engine: string
  readonly incident: CauseIncidentData
}

/**
 * What a surface brings to the open root incidents by process and cause, apart from the screens'
 * `ScreenSlots`, so a surface that shows no incident screen (the editors) implements nothing: its
 * grouped table and its table, its id, where a cause, a process and an incident open, and, where
 * it has addresses, their links. A cause and a process are no `ScreenTarget`: the surface narrows
 * its own screen to them.
 */
export interface InboxSlots {
  readonly GroupedTable: InboxGroupedTableSlot
  /** The table of a cause's incidents. */
  readonly Table: ScreenTableSlot
  readonly Id: ComponentType<ScreenIdProps>
  /** Opens a cause: the screen narrowed to its element, type and message, in its process. */
  readonly onCause: (cause: CauseListsGroupData, how: ScreenOpenHow) => void
  /** Shows a process alone: the screen narrowed to its key and tenant. */
  readonly onProcess: (process: CauseListsProcessData, how: ScreenOpenHow) => void
  /** Opens an incident at its instance (`kind: "instance"` with its `incidentId`). */
  readonly onOpen: (target: ScreenTarget, how: ScreenOpenHow) => void
  readonly causeLinkOf?: (cause: CauseListsGroupData) => string
  readonly processLinkOf?: (process: CauseListsProcessData) => string
  readonly linkOf?: (target: ScreenTarget) => string
}
