import { useId, type ReactNode } from "react"
import {
  cn,
  GroupedDataTable,
  type ColumnSort,
  type DataTableColumn,
  type DataTableGroup,
} from "@miragon/pulse-ui"
import { listTableCss } from "./list-table.js"

/** A column of a `GroupedListTable`: a `ListTableColumn` without the pinned column. */
export interface GroupedListTableColumn {
  label?: ReactNode
  align?: "left" | "right"
  /** A bare head without the caption treatment: for a head that holds a control, not a caption. */
  plain?: boolean
  className?: string
  /**
   * Hidden while the region is narrower (`COLUMN_BREAKPOINTS`, a container query on the region);
   * the groups' heads then span the columns that show.
   */
  hideBelow?: "sm" | "md" | "lg"
  sort?: ColumnSort
  /** Fits its content: as narrow as its cells' one line, a `NamedId` in them whole. */
  fit?: boolean
}

export interface GroupedListTableProps {
  columns: ReadonlyArray<GroupedListTableColumn>
  /**
   * The groups in their order, each a head of the caller's, its rows composed by hand (`ListRow`s
   * of `Td`s, one cell per column) and a foot that spans the columns where it has one; a row's
   * `label` names its group too, since a screen reader hears the focused row's name.
   */
  groups: ReadonlyArray<DataTableGroup>
  /** Names the table and its scroll region. */
  ariaLabel: string
  /**
   * Shown under the column heads when there is no group (the kit's `TableEmptyState`, say), in a
   * row across the columns that show.
   */
  empty?: ReactNode
  /** Lets a long caption wrap where the region is short of room (`ListTable`'s `wrapHeads`). */
  wrapHeads?: boolean
  /** What a screen reader hears after the name of a row whose copy is no id (`ListRow`'s `copyLabel`). */
  copyHint?: string
  /** Classes of the `<table>`. */
  className?: string
  /** Fills the height its flex column leaves it and scrolls its rows in its own region. */
  fill?: boolean
}

/**
 * A page's `ListTable` with its rows in groups, each under a head of its own: pulse-ui's
 * `GroupedDataTable` (one body, a head and a foot that open nothing, the target rows' one tab stop
 * and the arrows across the groups, each cell naming its column and its group in `headers`) in the
 * named scroll region (`ariaLabel`), with the columns a narrow region drops (`hideBelow`), the
 * columns that fit their content (`fit`) and the empty state under the column heads without a
 * group (`empty`). The rules of `hideBelow` hide a column by its cells' position, so they leave a
 * group's head, its foot and the empty state whole, each spanning the columns that show, but hide
 * a row of the caller's whose one cell spans the columns with the first column: such a row ("4
 * more causes · Show this process alone") goes in its group's `foot`. It serves a page's screen,
 * `fill` at the window's height: it neither caps its rows to a chat's height nor pages them, since
 * a screen of groups pages by a control of its own, and it pins no column.
 */
export function GroupedListTable({
  columns,
  groups,
  ariaLabel,
  empty,
  wrapHeads,
  copyHint,
  className,
  fill = false,
}: GroupedListTableProps) {
  const scope = useId()
  const css = listTableCss(scope, columns)
  const heads = columns.map((column, index): DataTableColumn => ({
    key: String(index),
    label: column.label,
    align: column.align,
    plain: column.plain,
    sort: column.sort,
    fit: column.fit,
    className: column.className,
  }))
  return (
    <div
      data-list-table={scope}
      className={cn("w-full min-w-0", fill && "flex min-h-0 flex-1 flex-col")}
    >
      {css && <style>{css}</style>}
      <GroupedDataTable
        label={ariaLabel}
        className={fill ? "min-h-0 flex-1" : undefined}
        columns={heads}
        groups={groups}
        empty={empty}
        wrapHeads={wrapHeads}
        copyHint={copyHint}
        tableClassName={className}
      />
    </div>
  )
}
