import {
  Fragment,
  useCallback,
  useId,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react"
import { cn } from "../lib/utils.js"
import { DataTable } from "./data-table.js"
import type { GroupedDataTableProps } from "./data-table-types.js"
import { TD_PADDING_Y } from "./table.js"

/**
 * The marks of the rows the table writes itself among the body's rows: a group's head, its foot
 * and the empty state. Each opens nothing, and its one cell spans the columns that show.
 */
const HEAD_SLOT = "data-table-group-head"
const FOOT_SLOT = "data-table-group-foot"
const EMPTY_SLOT = "data-table-empty"
const SPANNING_SLOTS: ReadonlySet<string> = new Set([HEAD_SLOT, FOOT_SLOT, EMPTY_SLOT])

/** The table's surface, which covers the hover fill of a row that opens nothing. */
const SURFACE = "bg-[var(--table-surface,var(--card))]"

/**
 * A group's foot cell: a body cell's look (`Td`: the row height, its padding, 13 px and the 1 px
 * rule in the border role below, which forced colours keep) on the table's surface.
 */
const FOOT_CELL = cn(
  "border-border text-dense h-row px-cell border-b align-middle",
  TD_PADDING_Y,
  SURFACE,
)

/**
 * A group's head cell: the foot's look at 600. The rule above it is the one that ends the row
 * above, the column heads' over the first group.
 */
const HEAD_CELL = cn(FOOT_CELL, "text-left font-semibold")

/**
 * The display of a spanning row's one cell, inline: a rule that hides a column by a cell's
 * position (`nth-child`, `ListTable`'s `hideBelow`) never hides the cell with the first column.
 */
const WHOLE: CSSProperties = { display: "table-cell" }

/** The rows of a table's section. */
const rowsOf = (section: Element) =>
  Array.from(section.querySelectorAll<HTMLTableRowElement>(":scope > tr"))

/** The column heads of the table a body stands in: the last row of its head. */
function columnHeadsOf(body: HTMLTableSectionElement): HTMLTableCellElement[] {
  const head = body.closest("table")?.querySelector(":scope > thead")
  const row = head ? rowsOf(head).at(-1) : undefined
  return row ? Array.from(row.cells) : []
}

/**
 * Names each column head (`id`, which `DataTable` gives none) and each cell of a group's rows by
 * the heads of its columns and of its group (`headers`), by its position in its row as a fitted
 * column's cells are marked: column spans counted, row spans not. A cell before the first head
 * names its columns alone. The one cell of a row the table writes itself (a head, a foot, the
 * empty state) spans the column heads that show (a rule may hide a column); a foot's names its
 * group itself.
 */
function markGroups(body: HTMLTableSectionElement, columnId: (index: number) => string) {
  const heads = columnHeadsOf(body)
  heads.forEach((cell, index) => {
    cell.id = columnId(index)
  })
  const shown = heads.filter((cell) => getComputedStyle(cell).display !== "none").length
  let group: string | undefined
  for (const row of rowsOf(body)) {
    const [first] = Array.from(row.cells)
    const slot = row.dataset.slot
    if (slot !== undefined && SPANNING_SLOTS.has(slot) && first) {
      if (slot === HEAD_SLOT) group = first.id
      first.colSpan = Math.max(1, shown)
      continue
    }
    let column = 0
    for (const cell of Array.from(row.cells)) {
      const spanned = heads.slice(column, column + cell.colSpan).map((head) => head.id)
      cell.setAttribute("headers", [...spanned, ...(group ? [group] : [])].join(" "))
      column += cell.colSpan
    }
  }
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value)
  else if (ref) (ref as { current: T | null }).current = value
}

/**
 * The grouped body's names and its heads' span, marked again as rows and cells come and go (the
 * body is observed), after each render (the columns may change) and as the region's width
 * changes, which may hide a column by a container query.
 */
function useGroupedBody(bodyRef: Ref<HTMLTableSectionElement> | undefined) {
  const base = useId()
  const [body, setBody] = useState<HTMLTableSectionElement | null>(null)
  const attach = useCallback(
    (element: HTMLTableSectionElement | null) => {
      setBody(element)
      setRef(bodyRef, element)
    },
    [bodyRef],
  )
  const mark = useCallback(() => {
    if (body) markGroups(body, (index) => `${base}-column-${String(index)}`)
  }, [body, base])
  useLayoutEffect(() => {
    mark()
  })
  useLayoutEffect(() => {
    if (!body) return
    const rows = new MutationObserver(mark)
    rows.observe(body, { childList: true, subtree: true })
    const region = body.closest("[role=region]")
    const width = region && typeof ResizeObserver !== "undefined" ? new ResizeObserver(mark) : null
    if (region) width?.observe(region)
    return () => {
      rows.disconnect()
      width?.disconnect()
    }
  }, [body, mark])
  const headId = (index: number) => `${base}-group-${String(index)}`
  return { attach, headId }
}

/**
 * A group's head: a row that opens nothing and takes no focus, its one cell spanning every column
 * until the body's mark narrows it to the columns that show, its display inline (`WHOLE`). Its
 * scope is the row: one body holds every group, so a head of the row group would claim the rows
 * of the groups after it; each cell of its group names it in `headers` instead.
 */
function GroupHead({ id, span, children }: { id: string; span: number; children: ReactNode }) {
  return (
    <tr data-slot={HEAD_SLOT}>
      <th id={id} scope="row" colSpan={span} style={WHOLE} className={HEAD_CELL}>
        {children}
      </th>
    </tr>
  )
}

/**
 * A row of data the table writes itself, a head's row in a data cell: a group's foot after its
 * rows, which names its group (`head`), at 400 in a body cell's look, or the empty state, whose
 * cell adds no padding and no rule. Its cell paints the table's surface over the row's hover fill.
 */
function DataRow({
  slot,
  head,
  span,
  className,
  children,
}: {
  slot: string
  head?: string
  span: number
  className: string
  children: ReactNode
}) {
  return (
    <tr data-slot={slot}>
      <td headers={head} colSpan={span} style={WHOLE} className={className}>
        {children}
      </td>
    </tr>
  )
}

/**
 * The kit's data table with its rows in groups, each under a head of its own (a process over its
 * incidents' causes): `DataTable`'s region, sticky column heads and compact rows, with one body
 * for every group. A group's head is a row that opens nothing (no target, no focus, no hover
 * fill), its content the caller's, at 600 under the rule that ends the row above, not sticky, its
 * one cell spanning the columns that show; a group's `foot` after its rows ("4 more causes") is
 * such a row at 400. The rows are composed by hand, as `DataTable`'s `children` are, and a
 * `DataTableRow` among them keeps its convention: a click or Enter opens it, Ctrl or Cmd with C
 * copies it, the target rows keep one tab stop, and the arrows, Home and End move between them
 * across the groups, past the heads and feet. Each cell names its column and its group in
 * `headers`; a target row's accessible name (its `label`) should name its group too, since a
 * screen reader hears the focused row's name, not a cell's heads. A row of the caller's whose one
 * cell spans the columns belongs in the foot: a rule that hides the first column by position
 * would hide it. Without a group the body holds `empty` in a row across the columns, so the
 * columns fit as they do with groups. Props and callbacks only, as `DataTable`.
 */
export function GroupedDataTable(props: GroupedDataTableProps) {
  const { groups, empty, bodyRef, ...table } = props
  const { attach, headId } = useGroupedBody(bodyRef)
  const span = table.columns.length
  return (
    <DataTable {...table} bodyRef={attach}>
      {groups.length === 0 && empty !== undefined && (
        <DataRow slot={EMPTY_SLOT} span={span} className={SURFACE}>
          {empty}
        </DataRow>
      )}
      {groups.map((group, index) => (
        <Fragment key={group.key}>
          <GroupHead id={headId(index)} span={span}>
            {group.head}
          </GroupHead>
          {group.rows}
          {group.foot !== undefined && (
            <DataRow slot={FOOT_SLOT} head={headId(index)} span={span} className={FOOT_CELL}>
              {group.foot}
            </DataRow>
          )}
        </Fragment>
      ))}
    </DataTable>
  )
}
