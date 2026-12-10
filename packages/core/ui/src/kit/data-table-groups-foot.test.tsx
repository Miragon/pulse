// @vitest-environment happy-dom
import axe from "axe-core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { GroupedDataTable } from "./data-table-groups.js"
import { DataTableRow } from "./data-table-target.js"
import type { DataTableColumn, DataTableGroup } from "./data-table-types.js"
import { Td } from "./table.js"

afterEach(() => {
  cleanup()
  document.head.querySelectorAll("style[data-probe]").forEach((style) => style.remove())
})

const COLUMNS: DataTableColumn[] = [
  { key: "element", label: "Element", fit: true },
  { key: "type", label: "Type" },
  { key: "count", label: "Incidents", align: "right", fit: true },
]

const cause = (key: string, element: string, count: number) => (
  <DataTableRow key={key} label={`${element}, ${String(count)} incidents`} onActivate={vi.fn()}>
    <Td>{element}</Td>
    <Td>Failed job</Td>
    <Td align="right">{count}</Td>
  </DataTableRow>
)

/** Two groups, the first with a foot after its rows: the incident screen's "Show this process alone". */
function Causes({ onShowAlone = vi.fn() }: { onShowAlone?: () => void }) {
  const groups: DataTableGroup[] = [
    {
      key: "order",
      head: "Order fulfillment",
      rows: [cause("c-1", "Charge card", 3), cause("c-2", "Ship parcel", 1)],
      foot: (
        <button type="button" onClick={onShowAlone}>
          Show this process alone
        </button>
      ),
    },
    { key: "invoice", head: "Invoicing", rows: [cause("c-3", "Send invoice", 2)] },
  ]
  return <GroupedDataTable label="Open incidents by process" columns={COLUMNS} groups={groups} />
}

const bodyRows = () =>
  Array.from(document.querySelectorAll<HTMLTableRowElement>("table > tbody > tr"))
const foot = () => document.querySelector<HTMLTableRowElement>("[data-slot=data-table-group-foot]")
const targets = () => bodyRows().filter((row) => row.hasAttribute("data-row-target"))

describe("GroupedDataTable: a group's foot", () => {
  it("follows the group's rows, before the next group's head, in a row of its own", () => {
    render(<Causes />)
    expect(bodyRows().map((row) => row.dataset.slot ?? row.textContent)).toEqual([
      "data-table-group-head",
      "Charge cardFailed job3",
      "Ship parcelFailed job1",
      "data-table-group-foot",
      "data-table-group-head",
      "Send invoiceFailed job2",
    ])
    expect(foot()?.cells).toHaveLength(1)
    expect(foot()?.cells[0].tagName).toBe("TD")
    expect(foot()?.cells[0].colSpan).toBe(COLUMNS.length)
  })

  it("opens nothing and takes no focus, while a control in it works", () => {
    const onShowAlone = vi.fn()
    render(<Causes onShowAlone={onShowAlone} />)
    const row = foot()!
    expect(row.hasAttribute("tabindex")).toBe(false)
    expect(row.hasAttribute("data-row-target")).toBe(false)
    expect(row.hasAttribute("aria-label")).toBe(false)
    fireEvent.click(screen.getByRole("button", { name: "Show this process alone" }))
    expect(onShowAlone).toHaveBeenCalledOnce()
  })

  it("is passed by the arrows, as a head is", () => {
    render(<Causes />)
    const [, ship, send] = targets()
    ship.focus()
    fireEvent.keyDown(ship, { key: "ArrowDown" })
    expect(document.activeElement).toBe(send)
    fireEvent.keyDown(send, { key: "ArrowUp" })
    expect(document.activeElement).toBe(ship)
  })

  it("names its group in `headers`, and spans the columns that show", () => {
    const style = document.createElement("style")
    style.dataset.probe = ""
    style.textContent = "tr > :nth-child(2) { display: none; }"
    document.head.append(style)
    render(<Causes />)
    const [cell] = foot()!.cells
    expect(document.getElementById(cell.getAttribute("headers") ?? "")?.textContent).toBe(
      "Order fulfillment",
    )
    expect(cell.colSpan).toBe(2)
  })

  it("states its display inline, so a rule that hides the first column never hides it", () => {
    // happy-dom drops `table-cell` from a style, so the server's markup shows what React writes.
    const markup = renderToStaticMarkup(<Causes />)
    const footRow = /<tr data-slot="data-table-group-foot"><td [^>]*>/.exec(markup)?.[0]
    expect(footRow).toContain('style="display:table-cell"')
    const empty = renderToStaticMarkup(
      <GroupedDataTable label="Causes" columns={COLUMNS} groups={[]} empty="None" />,
    )
    expect(/<tr data-slot="data-table-empty"><td [^>]*>/.exec(empty)?.[0]).toContain(
      'style="display:table-cell"',
    )
  })

  it("breaks no axe rule", async () => {
    const { container } = render(<Causes />)
    const result = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false }, "target-size": { enabled: false } },
    })
    expect(result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.length }))).toEqual([])
    expect(result.passes.map(({ id }) => id)).toContain("td-headers-attr")
  })
})
