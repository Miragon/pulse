import { useMemo } from "react"
import type { InboxGroupedTableProps, InboxSlots, InboxTableGroup } from "@miragon/pulse-blocks"
import type { CauseListsGroupData, CauseListsProcessData } from "@miragon/pulse-screens"
import { Button, TableEmptyState, Td } from "@miragon/pulse-ui"
import { GroupedListTable, ListRow } from "@miragon/pulse-widget-shell/widgets"
import type { Navigate } from "../../router/page-link.js"
import { incidentsUrlOf, type IncidentsFilter } from "../../router/incidents-address.js"
import { targetUrl, usePageSlots } from "../slots.js"

/** A group's rows as the page's table holds them: a `ListRow` each, linked to what it opens. */
function rowsOf<Row>(props: InboxGroupedTableProps<Row>, group: InboxTableGroup<Row>) {
  const { columns, rowKey, onOpen, linkOf, rowLabel, copyOf } = props
  return group.rows.map((row) => {
    const copy = copyOf(row)
    return (
      <ListRow
        key={rowKey(row)}
        label={rowLabel(row)}
        onOpen={() => {
          onOpen(row, { toSide: false })
        }}
        href={linkOf?.(row)}
        copy={copy.text}
        copyLabel={copy.label}
      >
        {/* One line per cell, so every row keeps the row height. */}
        {columns.map((column) => (
          <Td key={column.key} className="whitespace-nowrap">
            {column.cell(row)}
          </Td>
        ))}
      </ListRow>
    )
  })
}

/**
 * The page's grouped table of the open incidents by cause: widget-shell's `GroupedListTable` (its
 * named scroll region, a head and a foot per group that open nothing, the rows' one tab stop and the
 * arrows across the groups, a column a narrow region drops) at the height its screen leaves it,
 * with a `ListRow` per row in the one row convention (a click or Enter opens it, Ctrl or Cmd with
 * C copies what the block names and says so), each row a link to what it opens. The block owns the
 * columns, the cells, the heads, the feet and the words; without a group the kit's empty state
 * with the way out the block offers (`emptyAction`).
 */
function PageGroupedTable<Row>(props: InboxGroupedTableProps<Row>) {
  const { label, columns, groups, copyHint, empty, emptyAction } = props
  return (
    <GroupedListTable
      ariaLabel={label}
      fill
      copyHint={copyHint}
      columns={columns.map((column) => ({
        label: column.label,
        ...(column.hideBelow === undefined ? {} : { hideBelow: "sm" as const }),
      }))}
      groups={groups.map((group) => ({
        key: group.key,
        head: group.head,
        rows: rowsOf(props, group),
        foot: group.foot,
      }))}
      empty={
        <TableEmptyState
          action={
            emptyAction && (
              <Button type="button" variant="outline" size="sm" onClick={emptyAction.onClick}>
                {emptyAction.label}
              </Button>
            )
          }
        >
          {empty}
        </TableEmptyState>
      }
    />
  )
}

/**
 * The filter a cause opens at, in the scope it was clicked in (2.1): its process in its tenant, its
 * element, type and message's signature; what narrowed the list besides (a time, a search) is the
 * list's, not the cause's.
 */
function causeFilterOf(cause: CauseListsGroupData): IncidentsFilter {
  return {
    bpmnProcessId: cause.bpmnProcessId,
    ...(cause.tenantId === undefined ? {} : { tenantId: cause.tenantId }),
    elementId: cause.elementId,
    type: cause.type,
    signature: cause.signature,
  }
}

/** The filter that shows a process alone: the list's, narrowed to its key in its tenant. */
function processFilterOf(filter: IncidentsFilter, process: CauseListsProcessData): IncidentsFilter {
  return { ...filter, bpmnProcessId: process.bpmnProcessId, tenantId: process.tenantId }
}

/**
 * The slots the page brings to the incident blocks: its grouped table, the table and id of the
 * screens' blocks (`ScreenSlots`, a cause's incidents opening their instance with the incident in
 * focus), and where a cause and a process open, the incident screen narrowed to them in a new entry
 * of the page's history (a subject: the focus on the new heading), each a link a new tab opens, in
 * the scope it was clicked in (2.1): across engines, or on the engine the view is narrowed to
 * (`scope`).
 */
export function useIncidentSlots(
  navigate: Navigate,
  open: (filter: IncidentsFilter) => void,
  filter: IncidentsFilter,
  scope?: string,
): InboxSlots {
  const screen = usePageSlots(navigate)
  return useMemo(
    () => ({
      GroupedTable: PageGroupedTable,
      Table: screen.Table,
      Id: screen.Id,
      onOpen: screen.onOpen,
      linkOf: targetUrl,
      onCause: (cause) => {
        open(causeFilterOf(cause))
      },
      onProcess: (process) => {
        open(processFilterOf(filter, process))
      },
      causeLinkOf: (cause) => incidentsUrlOf(causeFilterOf(cause), scope),
      processLinkOf: (process) => incidentsUrlOf(processFilterOf(filter, process), scope),
    }),
    [screen, open, filter, scope],
  )
}
