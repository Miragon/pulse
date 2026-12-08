// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, within } from "@testing-library/react"
import { LocaleProvider, formatCount, setFormatLocale } from "@miragon/pulse-ui"
import type { InstanceListFilterData, ScopeCountsData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { InstanceFilterBar } from "./instance-filter-bar.js"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const LIST = WORLD_SCREENS.instanceList

interface Shown {
  readonly filter?: InstanceListFilterData
  /** The counts, `null` for none: the read of the filter failed. */
  readonly counts?: ScopeCountsData | null
  readonly historyNote?: string
  readonly locale?: string
}

function barOf({ filter = { scope: "running" }, counts, historyNote, locale = "en" }: Shown = {}) {
  const asked: InstanceListFilterData[] = []
  const { container } = render(
    <LocaleProvider locale={locale}>
      <InstanceFilterBar
        filter={filter}
        counts={
          counts === null
            ? undefined
            : (counts ?? LIST.counts ?? { running: 0, withIncident: 0, ended: 0, all: 0 })
        }
        busy={false}
        historyNote={historyNote}
        elementName={(elementId) =>
          elementId === "Activity_ReviewOrder" ? "Review order" : elementId
        }
        variables={{ refused: LIST.refusedVariableConditions }}
        legend={<button type="button">Legend</button>}
        onFilter={(next) => asked.push(next)}
      />
    </LocaleProvider>,
  )
  return { container, asked }
}

function radios(container: HTMLElement): [string, string | null][] {
  return within(container)
    .getAllByRole("radio")
    .map((radio) => [
      radio.textContent,
      radio.querySelector("[title]")?.getAttribute("title") ?? null,
    ])
}

describe("the filter bar of a process's instance list", () => {
  it("offers the scopes with their counts over the world's instance list", () => {
    const { container, asked } = barOf()

    expect(within(container).getByRole("radiogroup").getAttribute("aria-label")).toBe(
      "Show instances",
    )
    expect(radios(container)).toEqual([
      ["Running 2", "2"],
      ["With incident 1", "1"],
      ["Ended 1", "1"],
      ["All 3", "3"],
    ])
    expect(
      container.querySelector('[data-part="segment-count"][data-tone="danger"]'),
    ).not.toBeNull()
    fireEvent.click(within(container).getByRole("radio", { name: /^Ended/ }))
    expect(asked).toEqual([{ scope: "ended" }])
    expect(within(container).getByRole("button", { name: "Legend" })).toBeTruthy()
  })

  it("marks a count the engine stopped at and notes what the ended counts leave out", () => {
    const { container } = barOf({
      counts: {
        running: 10_000,
        withIncident: 0,
        ended: 0,
        all: 10_000,
        atLeast: ["running", "all"],
      },
      historyNote: "Ended and All update when you refresh.",
    })

    expect(radios(container)).toEqual([
      ["Running 10k+", formatCount({ atLeast: 10_000 })],
      ["With incident 0", "0"],
      ["Ended 0", "0"],
      ["All 10k+", formatCount({ atLeast: 10_000 })],
    ])
    expect(
      within(container)
        .getByRole("radio", { name: /^Ended/ })
        .getAttribute("title"),
    ).toBe("Ended and All update when you refresh.")
    expect(container.querySelector('[data-part="segment-count"][data-tone="danger"]')).toBeNull()
  })

  it("says each count unknown where the read of its filter failed, its controls kept", () => {
    const { container, asked } = barOf({
      counts: null,
      filter: { scope: "running", businessKey: "ORD-9" },
    })

    expect(radios(container)).toEqual([
      ["Running —count unknown", null],
      ["With incident —count unknown", null],
      ["Ended —count unknown", null],
      ["All —count unknown", null],
    ])
    expect(container.querySelector('[data-part="segment-count"][data-tone="danger"]')).toBeNull()
    const search = within(container).getByRole<HTMLInputElement>("searchbox", {
      name: "Search by business key",
    })
    expect(search.value).toBe("ORD-9")
    fireEvent.click(within(container).getByRole("radio", { name: /^All/ }))
    expect(asked).toEqual([{ scope: "all", businessKey: "ORD-9" }])
  })

  it("shows the element filtered to as a chip that clears it", () => {
    const { container, asked } = barOf({
      filter: { scope: "withIncident", elementId: "Activity_ReviewOrder", businessKey: "ORD-1" },
    })
    const chip = container.querySelector<HTMLElement>(
      '[data-part="filter-chip"][data-kind="element"]',
    )

    expect(chip?.textContent).toContain("Review order")
    expect(chip?.textContent).toContain("At")
    fireEvent.click(within(chip!).getByRole("button", { name: "Clear element filter" }))
    expect(asked).toEqual([{ scope: "withIncident", businessKey: "ORD-1" }])
  })

  it("searches the exact business key and adds a variable condition", () => {
    vi.useFakeTimers()
    const { container, asked } = barOf()
    const search = within(container).getByRole("searchbox", { name: "Search by business key" })

    expect((search as HTMLInputElement).placeholder).toBe("Business key")
    fireEvent.change(search, { target: { value: " ORD-1002 " } })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(asked).toEqual([{ scope: "running", businessKey: "ORD-1002" }])
    expect(within(container).getByRole("button", { name: "Filter by variables" })).toBeTruthy()
  })

  it("keeps its parts in the order they show at every width, so the tab order is the visible one", () => {
    const { container } = barOf({
      filter: {
        scope: "running",
        elementId: "Activity_ReviewOrder",
        variables: [{ name: "amount", operator: "greaterThan", value: "100" }],
      },
    })
    const bar = container.querySelector<HTMLElement>("[data-slot=toolbar]")!
    // The webview's filter-bar.test.tsx holds the order to the boxes Chromium lays out.
    const reordered = [bar, ...bar.querySelectorAll<HTMLElement>("*")].filter((part) =>
      /(^|[\s:])(order-|flex-row-reverse|flex-col-reverse|flex-wrap-reverse)/.test(
        part.getAttribute("class") ?? "",
      ),
    )
    const ahead = [...bar.querySelectorAll<HTMLElement>("[tabindex]")].filter(
      (part) => part.tabIndex > 0,
    )

    expect(reordered.map((part) => part.getAttribute("class"))).toEqual([])
    expect(ahead).toEqual([])
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      "Clear element filter",
      "Filter by variables, 1 condition",
      "Edit condition amount > 100",
      "Remove condition amount > 100",
      "Legend",
    ])
  })

  it("stands the legend in a column at the end of a wide bar's first row, a narrow bar folding it into the filters' row", () => {
    const { container } = barOf({
      filter: {
        scope: "running",
        elementId: "Activity_ReviewOrder",
        businessKey: "ORD-1",
        variables: [
          { name: "amount", operator: "greaterThan", value: "100" },
          { name: "region", operator: "equals", value: "north" },
        ],
      },
    })
    const bar = container.querySelector<HTMLElement>("[data-slot=toolbar]")!
    const legend = within(bar).getByRole("button", { name: "Legend" })
    const filters = [
      ...within(bar).getAllByRole("radio"),
      within(bar).getByRole("searchbox"),
      ...within(bar)
        .getAllByRole("button")
        .filter((button) => button !== legend),
    ]
    const parts = [...bar.querySelectorAll<HTMLElement>("div")].findLast((part) =>
      [legend, ...filters].every((each) => part.contains(each)),
    )!
    const [row, column] = [parts.firstElementChild!, parts.lastElementChild!]
    // Below the bar's 47.5rem both give up their box: their parts wrap in the toolbar's one row.
    const folds = (part: Element) => part.classList.contains("@max-[47.5rem]/bar:contents")
    const tabStops = [...bar.querySelectorAll<HTMLElement>("button, input")].filter(
      (part) => part.tabIndex >= 0,
    )

    expect(parts.children.length).toBe(2)
    expect(filters.filter((part) => !row.contains(part))).toEqual([])
    expect([row.contains(legend), column.contains(legend)]).toEqual([false, true])
    expect([folds(row), folds(column)]).toEqual([true, true])
    expect(
      filters.filter(
        (part) => !(part.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING),
      ),
    ).toEqual([])
    expect(tabStops.at(-1)).toBe(legend)
  })

  it("speaks German under a German locale", () => {
    const { container } = barOf({
      filter: { scope: "running", elementId: "Activity_X" },
      locale: "de",
    })

    expect(within(container).getByRole("radiogroup").getAttribute("aria-label")).toBe(
      "Instanzen zeigen",
    )
    expect(radios(container).map(([text]) => text)).toEqual([
      "Laufend 2",
      "Mit Incident 1",
      "Beendet 1",
      "Alle 3",
    ])
    expect(
      within(container).getByRole("searchbox", { name: "Nach Geschäftsschlüssel suchen" }),
    ).toBeTruthy()
    expect(within(container).getByRole("button", { name: "Elementfilter entfernen" })).toBeTruthy()
    expect(container.querySelector('[data-part="filter-chip"]')?.textContent).toContain("An")
  })
})
