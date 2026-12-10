// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { useState } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { GroupedDataTable } from "./data-table-groups.js"
import { DataTableRow } from "./data-table-target.js"
import type { DataTableColumn, RowActivation } from "./data-table-types.js"
import { Td } from "./table.js"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

interface Cause {
  id: string
  element: string
  type: string
  count: number
}

interface Process {
  key: string
  name: string
  causes: Cause[]
}

const PROCESSES: Process[] = [
  {
    key: "order",
    name: "Order fulfillment",
    causes: [
      { id: "c-1", element: "Charge card", type: "Failed job", count: 3 },
      { id: "c-2", element: "Ship parcel", type: "Failed job", count: 1 },
    ],
  },
  {
    key: "invoice",
    name: "Invoicing",
    causes: [
      { id: "c-3", element: "Send invoice", type: "Failed external task", count: 2 },
      { id: "c-4", element: "Book payment", type: "Failed job", count: 1 },
    ],
  },
]

const COLUMNS: DataTableColumn[] = [
  { key: "element", label: "Element", fit: true },
  { key: "type", label: "Type" },
  { key: "count", label: "Incidents", align: "right" },
]

const rowName = (process: Process, cause: Cause) =>
  `${process.name}: ${cause.element}, ${cause.type}, ${String(cause.count)} incidents`

function Causes({
  processes = PROCESSES,
  onOpen = vi.fn(),
  onCopy,
}: {
  processes?: Process[]
  onOpen?: (cause: Cause, how: RowActivation) => void
  onCopy?: (cause: Cause) => void
}) {
  return (
    <GroupedDataTable
      label="Open incidents by process"
      columns={COLUMNS}
      copyHint="Enter opens the row, Ctrl or Cmd+C copies its message."
      empty={<p>No open incidents</p>}
      groups={processes.map((process) => ({
        key: process.key,
        head: <span>{process.name}</span>,
        rows: process.causes.map((cause) => (
          <DataTableRow
            key={cause.id}
            label={rowName(process, cause)}
            onActivate={(how) => onOpen(cause, how)}
            onCopy={onCopy && (() => onCopy(cause))}
          >
            <Td>{cause.element}</Td>
            <Td>{cause.type}</Td>
            <Td align="right">{cause.count}</Td>
          </DataTableRow>
        )),
      }))}
    />
  )
}

const bodyRows = () =>
  Array.from(screen.getByRole("table").querySelectorAll<HTMLTableRowElement>("tbody > tr"))
const heads = () => bodyRows().filter((row) => row.dataset.slot === "data-table-group-head")
const causeRows = () => bodyRows().filter((row) => row.dataset.slot !== "data-table-group-head")

describe("GroupedDataTable: a head per group, a row that is no target", () => {
  it("heads each group in the body, in the groups' order, before its rows", () => {
    render(<Causes />)
    expect(screen.getByRole("table").querySelectorAll(":scope > tbody")).toHaveLength(1)
    expect(bodyRows().map((row) => row.textContent)).toEqual([
      "Order fulfillment",
      "Charge cardFailed job3",
      "Ship parcelFailed job1",
      "Invoicing",
      "Send invoiceFailed external task2",
      "Book paymentFailed job1",
    ])
  })

  it("takes no focus, has no row's name or hint and no hand, and a click on it opens nothing", () => {
    const onOpen = vi.fn()
    render(<Causes onOpen={onOpen} />)
    for (const head of heads()) {
      expect(head.hasAttribute("tabindex")).toBe(false)
      expect(head.hasAttribute("aria-label")).toBe(false)
      expect(head.hasAttribute("aria-describedby")).toBe(false)
      expect(head.className).not.toContain("cursor-pointer")
      fireEvent.click(head.cells[0])
      fireEvent.keyDown(head, { key: "Enter" })
    }
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("is one header cell of the row over every column, at 600 on the table's surface", () => {
    render(<Causes />)
    const [cell] = heads()[0].cells
    expect(cell.tagName).toBe("TH")
    expect(cell.getAttribute("scope")).toBe("row")
    expect(cell.colSpan).toBe(COLUMNS.length)
    expect(screen.getByRole("rowheader", { name: "Order fulfillment" })).toBe(cell)
    const classes = cell.className.split(" ")
    // A body cell's look with the rule below it, no tinted fill, never sticky.
    expect(classes).toEqual(
      expect.arrayContaining(["font-semibold", "border-b", "border-border", "h-row", "px-cell"]),
    )
    expect(classes).toContain("bg-[var(--table-surface,var(--card))]")
    expect(cell.className).not.toMatch(/\bsticky\b|bg-accent|bg-muted/)
    expect(heads()[0].className).toBe("")
  })

  it("states its display inline, so a rule that hides a column by position never hides it", () => {
    // happy-dom drops `table-cell` from a style, so the server's markup shows what React writes.
    const head = /<th [^>]*scope="row"[^>]*>/.exec(renderToStaticMarkup(<Causes />))?.[0]
    expect(head).toContain('style="display:table-cell"')
  })
})

describe("GroupedDataTable: the target rows across the groups", () => {
  it("gives the target rows of every group one tab stop, the region none", () => {
    render(<Causes />)
    expect(causeRows().map((row) => row.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"])
    expect(screen.getByRole("region").hasAttribute("tabindex")).toBe(false)
  })

  it("moves with ArrowDown and ArrowUp across the groups, past their heads", () => {
    render(<Causes />)
    const [, ship, send] = causeRows()
    ship.focus()
    fireEvent.keyDown(ship, { key: "ArrowDown" })
    expect(document.activeElement).toBe(send)
    expect(send.getAttribute("tabindex")).toBe("0")
    expect(ship.getAttribute("tabindex")).toBe("-1")
    fireEvent.keyDown(send, { key: "ArrowUp" })
    expect(document.activeElement).toBe(ship)
  })

  it("moves to the first row of the first group with Home, to the last of the last with End", () => {
    render(<Causes />)
    const [charge, ship, , book] = causeRows()
    ship.focus()
    fireEvent.keyDown(ship, { key: "End" })
    expect(document.activeElement).toBe(book)
    fireEvent.keyDown(book, { key: "ArrowDown" })
    expect(document.activeElement).toBe(book)
    fireEvent.keyDown(book, { key: "Home" })
    expect(document.activeElement).toBe(charge)
    fireEvent.keyDown(charge, { key: "ArrowUp" })
    expect(document.activeElement).toBe(charge)
  })

  it("keeps a row's name and hint, opens it on Enter and a click and copies it", () => {
    const onOpen = vi.fn()
    const onCopy = vi.fn()
    render(<Causes onOpen={onOpen} onCopy={onCopy} />)
    const [, process] = PROCESSES
    const send = screen.getByRole("row", { name: rowName(process, process.causes[0]) })
    expect(send).toBe(causeRows()[2])
    const hint = document.getElementById(send.getAttribute("aria-describedby") ?? "")
    expect(hint?.textContent).toBe("Enter opens the row, Ctrl or Cmd+C copies its message.")
    fireEvent.keyDown(send, { key: "Enter" })
    fireEvent.click(within(send).getByText("Send invoice"))
    fireEvent.keyDown(send, { key: "c", ctrlKey: true })
    expect(onOpen.mock.calls).toEqual([
      [process.causes[0], { toSide: false }],
      [process.causes[0], { toSide: false }],
    ])
    expect(onCopy).toHaveBeenCalledWith(process.causes[0])
  })
})

describe("GroupedDataTable: each cell names its column and its group", () => {
  const headersOf = (cell: Element) =>
    (cell.getAttribute("headers") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)

  it("names the column's head and the group's head in `headers`", () => {
    render(<Causes />)
    const [charge, , send] = causeRows()
    expect(Array.from(charge.cells).map(headersOf)).toEqual([
      ["Element", "Order fulfillment"],
      ["Type", "Order fulfillment"],
      ["Incidents", "Order fulfillment"],
    ])
    expect(Array.from(send.cells).map(headersOf)).toEqual([
      ["Element", "Invoicing"],
      ["Type", "Invoicing"],
      ["Incidents", "Invoicing"],
    ])
  })

  it("keeps its ids apart from another table's on the page", () => {
    render(
      <>
        <Causes />
        <Causes processes={[PROCESSES[1]]} />
      </>,
    )
    const ids = Array.from(document.querySelectorAll("[id]"), (element) => element.id)
    expect(new Set(ids).size).toBe(ids.length)
    const second = screen.getAllByRole("table")[1]
    const cell = second.querySelector("tbody td")
    const [column, group] = (cell?.getAttribute("headers") ?? "").split(" ")
    expect(second.contains(document.getElementById(column))).toBe(true)
    expect(document.getElementById(group)?.textContent).toBe("Invoicing")
  })

  it("names every column a cell spans, and a group added later", () => {
    const { rerender } = render(<Causes processes={[PROCESSES[0]]} />)
    const later: Process = { key: "later", name: "Payroll", causes: [] }
    rerender(<Causes processes={[PROCESSES[0], later]} />)
    expect(heads().map((head) => head.textContent)).toEqual(["Order fulfillment", "Payroll"])
    rerender(
      <GroupedDataTable
        label="Open incidents by process"
        columns={COLUMNS}
        groups={[
          {
            key: "payroll",
            head: "Payroll",
            rows: (
              <tr>
                <Td colSpan={2}>Every element</Td>
                <Td>4</Td>
              </tr>
            ),
          },
        ]}
      />,
    )
    const [wide, count] = causeRows()[0].cells
    expect(headersOf(wide)).toEqual(["Element", "Type", "Payroll"])
    expect(headersOf(count)).toEqual(["Incidents", "Payroll"])
  })

  it("names the cells of rows a group adds itself, while the table does not render again", async () => {
    // A group's rows with a state of their own: the rows it adds reach the body without a render
    // of the table, so only the body's observer names their cells.
    function Grows() {
      const [all, setAll] = useState(false)
      const shown = all ? PROCESSES[1].causes : PROCESSES[1].causes.slice(0, 1)
      return (
        <>
          {shown.map((cause) => (
            <DataTableRow key={cause.id} label={rowName(PROCESSES[1], cause)} onActivate={vi.fn()}>
              <Td>{cause.element}</Td>
              <Td>{cause.type}</Td>
              <Td align="right">{cause.count}</Td>
            </DataTableRow>
          ))}
          {!all && (
            <tr>
              <Td colSpan={3}>
                <button type="button" onClick={() => setAll(true)}>
                  Show every cause
                </button>
              </Td>
            </tr>
          )}
        </>
      )
    }
    render(
      <GroupedDataTable
        label="Open incidents by process"
        columns={COLUMNS}
        groups={[{ key: "invoice", head: "Invoicing", rows: <Grows /> }]}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Show every cause" }))
    const [, book] = causeRows()
    expect(book.textContent).toBe("Book paymentFailed job1")
    // The observer's records arrive after the click's task.
    await waitFor(() => {
      expect(Array.from(book.cells).map(headersOf)).toEqual([
        ["Element", "Invoicing"],
        ["Type", "Invoicing"],
        ["Incidents", "Invoicing"],
      ])
    })
  })
})
