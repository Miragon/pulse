// @vitest-environment happy-dom
import axe from "axe-core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import { GroupedDataTable } from "./data-table-groups.js"
import { DataTableRow } from "./data-table-target.js"
import type { DataTableColumn, DataTableGroup } from "./data-table-types.js"
import { Td } from "./table.js"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.head.querySelectorAll("style[data-probe]").forEach((style) => style.remove())
})

const COLUMNS: DataTableColumn[] = [
  { key: "element", label: "Element" },
  { key: "type", label: "Type" },
  { key: "count", label: "Incidents", align: "right" },
]

const GROUPS: DataTableGroup[] = [
  {
    key: "order",
    head: "Order fulfillment",
    rows: [
      <DataTableRow
        key="c-1"
        label="Order fulfillment: Charge card, 3 incidents"
        onActivate={vi.fn()}
      >
        <Td>Charge card</Td>
        <Td>Failed job</Td>
        <Td align="right">3</Td>
      </DataTableRow>,
    ],
  },
  {
    key: "invoice",
    head: "Invoicing",
    rows: [
      <DataTableRow key="c-2" label="Invoicing: Send invoice, 2 incidents" onActivate={vi.fn()}>
        <Td>Send invoice</Td>
        <Td>Failed external task</Td>
        <Td align="right">2</Td>
      </DataTableRow>,
    ],
  },
]

function Causes({
  groups = GROUPS,
  skeletonRows,
}: {
  groups?: DataTableGroup[]
  skeletonRows?: number
}) {
  return (
    <GroupedDataTable
      label="Open incidents by process"
      columns={COLUMNS}
      groups={groups}
      skeletonRows={skeletonRows}
      empty={<p>No open incidents</p>}
    />
  )
}

/** A rule that hides a column by its cells' position, as a narrow region's container query does. */
function hideColumn(position: number) {
  const style = document.createElement("style")
  style.dataset.probe = ""
  style.textContent = `tr > :nth-child(${String(position)}) { display: none; }`
  document.head.append(style)
}

/** The spans of the cells of the rows the table writes itself: the heads, else the empty state. */
const spansOf = (slot: string) =>
  Array.from(
    document.querySelectorAll<HTMLTableCellElement>(`[data-slot=${slot}] > *`),
    (cell) => cell.colSpan,
  )
const headSpans = () => spansOf("data-table-group-head")

describe("GroupedDataTable: a head spans the columns that show", () => {
  it("spans every column, and one less where a rule hides a column", () => {
    const { unmount } = render(<Causes />)
    expect(headSpans()).toEqual([3, 3])
    unmount()
    hideColumn(2)
    render(<Causes />)
    expect(headSpans()).toEqual([2, 2])
  })

  it("spans its empty state over the columns that show, as it spans a head", () => {
    hideColumn(1)
    render(<Causes groups={[]} />)
    expect(spansOf("data-table-empty")).toEqual([2])
  })

  it("spans again as the region's width hides or shows a column", () => {
    const observed = new Map<Element, () => void>()
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe(target: Element) {
          observed.set(target, this.callback)
        }
        disconnect() {}
      },
    )
    render(<Causes />)
    const resized = () => act(() => observed.get(screen.getByRole("region"))?.())
    expect(headSpans()).toEqual([3, 3])
    hideColumn(3)
    resized()
    expect(headSpans()).toEqual([2, 2])
    document.head.querySelector("style[data-probe]")?.remove()
    resized()
    expect(headSpans()).toEqual([3, 3])
  })
})

describe("GroupedDataTable: its body for the caller", () => {
  it("hands its one body to `bodyRef`, an object or a function, with or without groups", () => {
    const object = { current: null as HTMLTableSectionElement | null }
    const handed = vi.fn<(body: HTMLTableSectionElement | null) => void>()
    const { rerender } = render(
      <GroupedDataTable label="Causes" columns={COLUMNS} groups={GROUPS} bodyRef={object} />,
    )
    expect(object.current).toBe(document.querySelector("tbody"))
    rerender(<GroupedDataTable label="Causes" columns={COLUMNS} groups={[]} bodyRef={handed} />)
    expect(handed).toHaveBeenLastCalledWith(document.querySelector("tbody"))
  })

  it("names its cells on a page without ResizeObserver, its heads spanning every column", () => {
    vi.stubGlobal("ResizeObserver", undefined)
    render(<Causes />)
    expect(headSpans()).toEqual([3, 3])
    expect(document.querySelector("tbody td")?.getAttribute("headers")).toMatch(/\S+ \S+/)
  })
})

describe("GroupedDataTable: without groups, and while it loads", () => {
  it("shows its empty state under the column heads, the region a tab stop", () => {
    render(<Causes groups={[]} />)
    const region = screen.getByRole("region", { name: "Open incidents by process" })
    expect(screen.getAllByRole("columnheader").map((head) => head.textContent)).toEqual([
      "Element",
      "Type",
      "Incidents",
    ])
    // A row of its own across the columns, which opens nothing.
    const rows = region.querySelectorAll<HTMLTableRowElement>("tbody > tr")
    expect(rows).toHaveLength(1)
    expect(rows[0].dataset.slot).toBe("data-table-empty")
    expect(rows[0].hasAttribute("tabindex")).toBe(false)
    expect(rows[0].cells[0].colSpan).toBe(3)
    expect(rows[0].cells[0].contains(screen.getByText("No open incidents"))).toBe(true)
    expect(region.getAttribute("tabindex")).toBe("0")
  })

  it("fits the same columns with and without a group, so the heads stay where they stand", () => {
    // The element and the count fit their one line, the type takes the room they leave.
    const columns = COLUMNS.map((column) => ({ ...column, fit: column.key !== "type" }))
    const fits = () =>
      screen.getAllByRole("columnheader").map((head) => head.className.includes("w-[1%]"))
    const { rerender } = render(
      <GroupedDataTable label="Causes" columns={columns} groups={GROUPS} empty="None" />,
    )
    expect(fits()).toEqual([true, false, true])
    rerender(<GroupedDataTable label="Causes" columns={columns} groups={[]} empty="None" />)
    expect(fits()).toEqual([true, false, true])
  })

  it("leaves its body without a row when it has neither a group nor an empty state", () => {
    render(<GroupedDataTable label="Causes" columns={COLUMNS} groups={[]} />)
    expect(document.querySelectorAll("tbody > tr")).toHaveLength(0)
  })

  it("shows no empty state while it has a group", () => {
    render(<Causes />)
    expect(screen.queryByText("No open incidents")).toBeNull()
  })

  it("draws placeholder rows and no head while it loads", () => {
    render(<Causes skeletonRows={2} />)
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true")
    expect(headSpans()).toEqual([])
    expect(document.querySelector("thead")).toBeNull()
  })
})

describe("GroupedDataTable under axe", () => {
  // Rules that need a layout (contrast, target size) do not apply in happy-dom.
  const LAYOUT_RULES = ["color-contrast", "target-size"]

  const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]
  // A page's landmarks are its own, not a table's.
  const PAGE_RULES = ["region", "landmark-one-main", "page-has-heading-one"]

  const violationsOf = async (container: HTMLElement) => {
    const result = await axe.run(container, {
      runOnly: { type: "tag", values: TAGS },
      rules: Object.fromEntries(
        [...LAYOUT_RULES, ...PAGE_RULES].map((rule) => [rule, { enabled: false }]),
      ),
    })
    return {
      violations: result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.length })),
      passes: result.passes.map(({ id }) => id),
    }
  }

  it("breaks no rule with groups: each head and each cell's headers pass", async () => {
    const { container } = render(<Causes />)
    const { violations, passes } = await violationsOf(container)
    expect(violations).toEqual([])
    expect(passes).toEqual(
      expect.arrayContaining(["td-headers-attr", "th-has-data-cells", "scope-attr-valid"]),
    )
  })

  it("breaks no rule without a group", async () => {
    const { container } = render(<Causes groups={[]} />)
    expect((await violationsOf(container)).violations).toEqual([])
  })
})
