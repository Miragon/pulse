// @vitest-environment happy-dom
import axe from "axe-core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { LocaleProvider, TableEmptyState, Td, ToastProvider } from "@miragon/pulse-ui"
import { GroupedListTable, type GroupedListTableColumn } from "./grouped-list-table.js"
import { ListRow } from "./list-row.js"
import { COLUMN_BREAKPOINTS } from "./list-table.js"

const writeText = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
  Object.defineProperty(document, "execCommand", { configurable: true, value: () => false })
})

afterEach(cleanup)

interface Cause {
  id: string
  element: string
  message: string
  engines: string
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
      { id: "c-1", element: "Charge card", message: "Card declined", engines: "prod-1", count: 3 },
      { id: "c-2", element: "Ship parcel", message: "No carrier", engines: "prod-1 +1", count: 1 },
    ],
  },
  {
    key: "invoice",
    name: "Invoicing",
    causes: [
      {
        id: "c-3",
        element: "Send invoice",
        message: "Mail server down",
        engines: "prod-2",
        count: 2,
      },
    ],
  },
]

/** The incident screen's columns, in short: the element and the engines drop on a narrow region. */
const COLUMNS: GroupedListTableColumn[] = [
  { label: "Element", hideBelow: "sm", fit: true },
  { label: "Cause" },
  { label: "Engines", hideBelow: "md" },
  { label: "Incidents", align: "right", fit: true },
]

const rowName = (process: Process, cause: Cause) =>
  `${process.name}: ${cause.element}, ${cause.message}, ${String(cause.count)} incidents`

function Causes({
  processes = PROCESSES,
  columns = COLUMNS,
  onOpen = vi.fn(),
  foot,
}: {
  processes?: Process[]
  columns?: GroupedListTableColumn[]
  onOpen?: (cause: Cause) => void
  /** A row after a group's causes, across the columns. */
  foot?: (process: Process) => string
}) {
  return (
    <LocaleProvider locale="en">
      <ToastProvider>
        <GroupedListTable
          ariaLabel="Open incidents by process"
          columns={columns}
          fill
          copyHint="Enter opens the row, Ctrl or Cmd+C copies its message."
          empty={<TableEmptyState>No open incidents</TableEmptyState>}
          groups={processes.map((process) => ({
            key: process.key,
            head: process.name,
            foot: foot?.(process),
            rows: process.causes.map((cause) => (
              <ListRow
                key={cause.id}
                label={rowName(process, cause)}
                onOpen={() => onOpen(cause)}
                copy={cause.message}
                copyLabel="Incident message"
              >
                <Td>{cause.element}</Td>
                <Td>{cause.message}</Td>
                <Td>{cause.engines}</Td>
                <Td align="right">{cause.count}</Td>
              </ListRow>
            )),
          }))}
        />
      </ToastProvider>
    </LocaleProvider>
  )
}

const table = () => screen.getByRole("table", { name: "Open incidents by process" })
const heads = () =>
  Array.from(table().querySelectorAll<HTMLTableRowElement>("[data-slot=data-table-group-head]"))
const causeRows = () =>
  Array.from(table().querySelectorAll<HTMLTableRowElement>("tbody > tr[data-row-target]"))

describe("GroupedListTable: a page's table of rows in groups", () => {
  it("scrolls in its named region at the height its flex column leaves it", () => {
    render(<Causes />)
    const region = screen.getByRole("region", { name: "Open incidents by process" })
    expect(region.contains(table())).toBe(true)
    expect(region.className).toContain("@container")
    const frame = region.closest<HTMLElement>("[data-slot=data-table]")!.parentElement!
    expect(frame.className.split(" ")).toEqual(expect.arrayContaining(["flex-1", "flex-col"]))
  })

  it("heads each group with a row that opens nothing, before rows that keep their names", () => {
    const onOpen = vi.fn()
    render(<Causes onOpen={onOpen} />)
    expect(heads().map((head) => head.textContent)).toEqual(["Order fulfillment", "Invoicing"])
    for (const head of heads()) {
      expect(head.hasAttribute("tabindex")).toBe(false)
      fireEvent.click(head.cells[0])
    }
    expect(onOpen).not.toHaveBeenCalled()
    const [, process] = PROCESSES
    const send = screen.getByRole("row", { name: rowName(process, process.causes[0]) })
    fireEvent.click(within(send).getByText("Send invoice"))
    expect(onOpen).toHaveBeenCalledWith(process.causes[0])
  })

  it("keeps one tab stop and moves across the groups past their heads", () => {
    render(<Causes />)
    const [charge, ship, send] = causeRows()
    expect(causeRows().map((row) => row.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"])
    ship.focus()
    fireEvent.keyDown(ship, { key: "ArrowDown" })
    expect(document.activeElement).toBe(send)
    fireEvent.keyDown(send, { key: "Home" })
    expect(document.activeElement).toBe(charge)
    fireEvent.keyDown(charge, { key: "End" })
    expect(document.activeElement).toBe(send)
  })

  it("copies a row's message with Ctrl or Cmd+C and says so", async () => {
    render(<Causes />)
    const [charge] = causeRows()
    fireEvent.keyDown(charge, { key: "c", ctrlKey: true })
    expect(writeText).toHaveBeenCalledWith("Card declined")
    expect(await screen.findByText("Incident message copied")).toBeTruthy()
  })

  it("names each cell's column and group in `headers`", () => {
    render(<Causes />)
    const [, , send] = causeRows()
    const named = Array.from(send.cells, (cell) =>
      (cell.getAttribute("headers") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent),
    )
    expect(named).toEqual([
      ["Element", "Invoicing"],
      ["Cause", "Invoicing"],
      ["Engines", "Invoicing"],
      ["Incidents", "Invoicing"],
    ])
  })
})

describe("GroupedListTable: the columns a narrow region drops", () => {
  it("hides them by position and spans each head over the columns that show", () => {
    render(<Causes />)
    // happy-dom reads no container query: the region is as narrow as one under `sm`.
    const shown = Array.from(table().querySelectorAll("thead th"))
      .filter((cell) => getComputedStyle(cell).display !== "none")
      .map((cell) => cell.textContent)
    expect(shown).toEqual(["Cause", "Incidents"])
    expect(heads().map((head) => head.cells[0].colSpan)).toEqual([2, 2])
    // A wider region shows them again (`ListTable`'s rules, by the region's width).
    const css = document.querySelector("[data-list-table] style")?.textContent ?? ""
    expect(css).toContain(`@container (min-width: ${COLUMN_BREAKPOINTS.sm})`)
    expect(css).toContain(`@container (min-width: ${COLUMN_BREAKPOINTS.md})`)
  })

  it("keeps a head whole where its first column hides: its display stands inline", () => {
    const markup = renderToStaticMarkup(<Causes />)
    expect(markup).toContain("tr > :nth-child(1) { display: none; }")
    expect(/<th [^>]*scope="row"[^>]*>/.exec(markup)?.[0]).toContain('style="display:table-cell"')
  })

  it("keeps a group's foot whole, spanning the columns that show", () => {
    const foot = (process: Process) => `Only the newest of ${process.name}. Show it alone`
    render(<Causes foot={foot} />)
    const feet = Array.from(
      table().querySelectorAll<HTMLTableRowElement>("[data-slot=data-table-group-foot]"),
    )
    expect(feet.map((row) => [row.textContent, row.cells[0].colSpan])).toEqual([
      ["Only the newest of Order fulfillment. Show it alone", 2],
      ["Only the newest of Invoicing. Show it alone", 2],
    ])
    expect(feet.some((row) => row.hasAttribute("tabindex"))).toBe(false)
    // Its display stands inline, which the rule hiding the first column by position never beats.
    const markup = renderToStaticMarkup(<Causes foot={foot} />)
    expect(/<tr data-slot="data-table-group-foot"><td [^>]*>/.exec(markup)?.[0]).toContain(
      'style="display:table-cell"',
    )
  })

  it("fits a column marked `fit` to its one line", () => {
    render(<Causes />)
    const [element, cause, , count] = Array.from(table().querySelectorAll("thead th"))
    expect(element.className).toContain("w-[1%]")
    expect(count.className).toContain("w-[1%]")
    expect(cause.className).not.toContain("w-[1%]")
    const [charge] = causeRows()
    expect(Array.from(charge.cells, (cell) => cell.hasAttribute("data-fit"))).toEqual([
      true,
      false,
      false,
      true,
    ])
  })
})

describe("GroupedListTable without a group", () => {
  it("shows its empty state under the column heads, across the columns that show", () => {
    render(<Causes processes={[]} />)
    const region = screen.getByRole("region", { name: "Open incidents by process" })
    expect(region.contains(screen.getByText("No open incidents"))).toBe(true)
    expect(table().querySelectorAll("thead th")).toHaveLength(COLUMNS.length)
    const rows = table().querySelectorAll<HTMLTableRowElement>("tbody > tr")
    expect(Array.from(rows, (row) => [row.dataset.slot, row.cells[0].colSpan])).toEqual([
      ["data-table-empty", 2],
    ])
  })
})

describe("GroupedListTable under axe", () => {
  it.each([
    ["with groups", PROCESSES],
    ["without a group", []],
  ])("breaks no rule %s", async (_case, processes) => {
    // Every column shows: a hidden first column hides the head in happy-dom, which drops an
    // inline `table-cell`.
    const columns = COLUMNS.map(({ label, align, fit }) => ({ label, align, fit }))
    const { container } = render(<Causes processes={processes} columns={columns} />)
    const result = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false }, "target-size": { enabled: false } },
    })
    expect(result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.length }))).toEqual([])
  })
})
