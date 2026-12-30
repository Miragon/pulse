// @vitest-environment happy-dom
/**
 * The cockpit's instance list by variable conditions and an exact business key (#980), over its
 * feed's answers: the conditions it opened on show as chips, each by its name, operator and value as
 * it compares (text quoted), in English and German, and a chip removes its condition, asking the feed without it
 * and handing the focus to the nearest that remains; the cockpit adds one by its entry, no dialog
 * (D10, instances-condition-entry.test.tsx); Load
 * more keeps the conditions; a count the engine stopped at reads `≥ n`; the engine's refusal of the
 * conditions is the list's one state with the way out, never its raw text; a business key the list
 * opened on stands in for the search, and removing it hands the focus to the search. A list that
 * matches nothing says so by the page's filters, not by the reader's clicks; conditions on a key in
 * several tenants search one, and a search beside them finds whole business keys alone, which
 * stands under the bar. Clearing refused conditions hands the focus to the search, or to what
 * stands in for it, but never takes it from where the reader went meanwhile.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { type VariableConditionData, VariableConditionTypes } from "@miragon/pulse-screens"
import { formatTimestamp } from "@miragon/pulse-ui"
import { createViewQueryClient, TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../tool-names.js"
import type { ProcessInstancesData } from "../view-models.js"
import { RoutedInstances } from "./routed-instances.test-support.js"

afterEach(cleanup)

const row = (id: string, businessKey: string) => ({
  id,
  businessKey,
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  version: 2,
  suspended: false,
  hasIncident: false,
  startTime: "2026-11-30T09:15:00.000Z",
})

const ROUTE: VariableConditionData = { name: "route", operator: "equals", value: "review" }
const AMOUNT: VariableConditionData = { name: "amount", operator: "greaterThan", value: "100" }

/** A first page of pulse-order by the route condition, its next page by a cursor. */
const BY_ROUTE: ProcessInstancesData = {
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  namesDefinitionId: "pulse-order:1:pulse-order",
  totalCount: 2,
  returnedCount: 2,
  allCount: 2,
  withIncidentCount: 0,
  suspendedCount: null,
  next: "cursor-2",
  instances: [row("i-1", "ORD-1"), row("i-2", "ORD-2")],
  filters: { variables: [ROUTE] },
  fetchedAt: "2026-11-30T10:00:00.000Z",
  engineId: "c8",
}

const PLAIN: ProcessInstancesData = { ...BY_ROUTE, next: null, filters: {} }

interface Shown {
  readonly data?: ProcessInstancesData | null
  readonly feed?: (args: Record<string, unknown>) => ProcessInstancesData
  readonly businessKey?: string
  readonly variables?: readonly VariableConditionData[]
  readonly locale?: "en" | "de"
}

/**
 * The list over `data`, by default the page of the conditions it opened on (`businessKey`,
 * `variables`), its feed's calls recorded.
 */
function renderList({
  feed = () => PLAIN,
  businessKey,
  variables = [ROUTE],
  data = { ...BY_ROUTE, filters: { businessKey, variables } },
  locale = "en",
}: Shown = {}) {
  const calls: Array<Record<string, unknown>> = []
  render(
    <TestViewHost
      locale={locale}
      tools={{
        [ENGINE_PROCESS_INSTANCES_DATA]: (args: Record<string, unknown>) => {
          calls.push(args)
          return feed(args)
        },
      }}
    >
      <RoutedInstances data={data} conditions={{ businessKey, variables }} />
    </TestViewHost>,
  )
  return calls
}

describe("the cockpit's instance list by variable conditions", () => {
  it("shows the conditions it opened on as chips, and offers no dialog to add one", async () => {
    renderList({ variables: [ROUTE, AMOUNT, { name: "note", operator: "like", value: "rush*" }] })
    expect(
      await screen.findByRole("button", { name: 'Remove filter route = "review"' }),
    ).toBeDefined()
    expect(screen.getByRole("button", { name: "Remove filter amount > 100" })).toBeDefined()
    expect(screen.getByRole("button", { name: 'Remove filter note matches "rush*"' })).toBeDefined()
    expect(screen.queryByRole("button", { name: /Filter by variables/ })).toBeNull()
    expect(document.querySelector("dialog")).toBeNull()
  })

  it("words each value as it compares: text quoted, a date in German, a typed one as it is", async () => {
    renderList({
      locale: "de",
      variables: [
        { name: "id", operator: "equals", value: "1001", as: "text" },
        { name: "paid", operator: "notEquals", value: "true" },
        { name: "dueAt", operator: "lessThan", value: "2026-03-15T10:00:00Z", as: "date" },
        { name: "note", operator: "like", value: "x*" },
        { name: "gift", operator: "equals", value: "", as: "null" },
      ],
    })
    for (const label of [
      'id = "1001"',
      "paid ≠ true",
      `dueAt < ${formatTimestamp("2026-03-15T10:00:00Z")}`,
      'note passt zu "x*"',
      "gift = null",
    ]) {
      expect(await screen.findByRole("button", { name: `Filter ${label} entfernen` })).toBeDefined()
    }
  })

  // The chat's bundle holds no code of the screens' format, so this holds the chip to its rule.
  it.each([
    "007",
    "-0",
    "00",
    "0",
    "0.5",
    "-1.50",
    "1.",
    "+1",
    "1e3",
    " 1",
    "true",
    "True",
    "x",
    "",
  ])("quotes %j exactly where it compares as text", async (value) => {
    const condition: VariableConditionData = { name: "a", operator: "equals", value }
    renderList({ variables: [condition] })
    const text = VariableConditionTypes.of(condition) === "text"
    const chip = await screen.findByText(/^a = /)
    expect(chip.textContent).toBe(`a = ${text ? JSON.stringify(value) : value}`)
  })

  it("removes a condition by its chip, asking the feed without it, the focus on the next chip", async () => {
    const calls = renderList({ variables: [ROUTE, AMOUNT] })
    fireEvent.click(await screen.findByRole("button", { name: 'Remove filter route = "review"' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ variables: [AMOUNT] })
    const next = screen.getByRole("button", { name: "Remove filter amount > 100" })
    expect(document.activeElement).toBe(next)

    fireEvent.click(next)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]).not.toHaveProperty("variables")
    expect(screen.queryByRole("button", { name: /^Remove filter/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("searchbox"))
  })

  it("keeps the conditions on Load more, paging by the cursor of the page before", async () => {
    const calls = renderList()
    fireEvent.click(await screen.findByText("Load more"))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ after: "cursor-2", variables: [ROUTE] })
    expect(calls[0]).not.toHaveProperty("firstResult")
  })

  it("reads a count the engine stopped at as a lower bound", async () => {
    renderList({
      data: { ...BY_ROUTE, totalCount: 5000, allCount: 5000, atLeast: ["totalCount", "allCount"] },
    })
    expect(await screen.findByText(/Showing 2 of ≥ 5,000 instances/)).toBeDefined()
  })

  it("says the engine refused the conditions as the list's one state, and clears them", async () => {
    const calls = renderList({
      data: null,
      feed: (args) => {
        if (args.variables !== undefined) {
          throw new Error('[REFUSED_CONDITION] Engine "shop" takes at most 3 variable conditions.')
        }
        return PLAIN
      },
    })
    expect(await screen.findByText("The engine can't search by these conditions")).toBeDefined()
    expect(screen.queryByText(/takes at most 3/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Clear conditions" }))
    expect(await screen.findByText("ORD-1")).toBeDefined()
    expect(calls.at(-1)).not.toHaveProperty("variables")
  })
})

describe("refused conditions under the view's own retries", () => {
  it("are said at once, from one call", async () => {
    const calls: unknown[] = []
    render(
      <TestViewHost
        client={createViewQueryClient()}
        tools={{
          [ENGINE_PROCESS_INSTANCES_DATA]: (args: Record<string, unknown>) => {
            calls.push(args)
            throw new Error("[REFUSED_CONDITION] too many")
          },
        }}
      >
        <RoutedInstances data={null} conditions={{ variables: [ROUTE] }} />
      </TestViewHost>,
    )
    // A retry would wait out its first backoff (1 s) first: 500 ms stays well below it.
    const said = "The engine can't search by these conditions"
    expect(await screen.findByText(said, undefined, { timeout: 500 })).toBeDefined()
    expect(calls).toHaveLength(1)
  })
})

describe("the focus once refused conditions are cleared", () => {
  const refusing = (args: Record<string, unknown>) => {
    if (args.variables !== undefined) throw new Error("[REFUSED_CONDITION] too many")
    return PLAIN
  }
  const clear = async () => {
    const button = await screen.findByRole("button", { name: "Clear conditions" })
    button.focus()
    fireEvent.click(button)
  }

  it("goes to the search under the list's bar", async () => {
    renderList({ variables: [ROUTE, AMOUNT], feed: refusing })
    fireEvent.click(await screen.findByRole("button", { name: 'Remove filter route = "review"' }))
    await clear()
    expect(document.activeElement).toBe(screen.getByRole("searchbox"))
  })

  it("goes to the business key's chip that stands in for the search", async () => {
    renderList({ businessKey: "ORD-1", variables: [ROUTE, AMOUNT], feed: refusing })
    fireEvent.click(await screen.findByRole("button", { name: 'Remove filter route = "review"' }))
    await clear()
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: 'Remove filter Business key "ORD-1"' }),
    )
  })

  it("goes to the search once a list that never loaded shows it", async () => {
    renderList({ data: null, feed: refusing })
    await clear()
    const search = await screen.findByRole("searchbox")
    expect(document.activeElement).toBe(search)
  })

  it("stays where the reader went while that list loaded", async () => {
    const elsewhere = document.body.appendChild(document.createElement("button"))
    renderList({ data: null, feed: refusing })
    await clear()
    elsewhere.focus()
    await screen.findByRole("searchbox")
    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })
})

describe("a search beside conditions", () => {
  const WORDS = "With conditions, the search finds a whole business key, never a part of one."
  /** The feed's page of what it was asked for, as it echoes it. */
  const echoing = ({ search, variables }: Record<string, unknown>) =>
    ({ ...PLAIN, filters: { search, variables } }) as ProcessInstancesData

  it("says it now finds whole keys, and no more once the conditions are gone", async () => {
    const calls = renderList({ feed: echoing, variables: [ROUTE] })
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "ORD" } })
    expect(await screen.findByText(WORDS)).toBeDefined()
    expect(calls.at(-1)).toMatchObject({ search: "ORD", variables: [ROUTE] })

    fireEvent.click(screen.getByRole("button", { name: 'Remove filter route = "review"' }))
    await waitFor(() => expect(screen.queryByText(WORDS)).toBeNull())
    expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("ORD")
    expect(calls.at(-1)).toMatchObject({ search: "ORD" })
  })

  it("says it once where nothing matches, and what the search finds without conditions", async () => {
    const NOTHING = { totalCount: 0, returnedCount: 0, allCount: 0, instances: [] }
    renderList({ feed: (args) => ({ ...echoing(args), ...NOTHING }), variables: [ROUTE] })
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "ORD" } })
    await screen.findByText(WORDS)
    expect(screen.getByText("No instances match the filter.")).toBeDefined()
    expect(screen.queryByText(/^The search finds/)).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: 'Remove filter route = "review"' }))
    expect(await screen.findByText(/^The search finds part of a business key/)).toBeDefined()
  })

  it("says so in German, and nothing where nothing is searched", async () => {
    renderList({ feed: echoing, variables: [ROUTE], locale: "de" })
    const search = await screen.findByRole("searchbox")
    const words =
      "Mit Bedingungen findet die Suche einen ganzen Geschäftsschlüssel, nie einen Teil davon."
    expect(screen.queryByText(words)).toBeNull()
    fireEvent.change(search, { target: { value: "ORD" } })
    expect(await screen.findByText(words)).toBeDefined()
  })
})

describe("a list by conditions that finds nothing", () => {
  const NOTHING = { totalCount: 0, returnedCount: 0, allCount: 0, next: null, instances: [] }

  it("says nothing matches its conditions, never that the process runs none", async () => {
    renderList({ data: { ...BY_ROUTE, ...NOTHING } })
    expect(await screen.findByText("No instances match the filter.")).toBeDefined()
    expect(screen.queryByText(/^No running instances/)).toBeNull()
  })

  it("says the process runs none once its conditions are removed", async () => {
    renderList({ data: { ...BY_ROUTE, ...NOTHING }, feed: () => ({ ...PLAIN, ...NOTHING }) })
    fireEvent.click(await screen.findByRole("button", { name: 'Remove filter route = "review"' }))
    expect(
      await screen.findByText("No running instances for this process definition."),
    ).toBeDefined()
  })
})

describe("conditions on a key in several tenants", () => {
  it.each([
    [
      "en",
      "north",
      "Conditions search only these instances: Tenant north. For another tenant, open its process from the overview.",
    ],
    [
      "de",
      null,
      "Bedingungen durchsuchen nur diese Instanzen: Ohne Mandant. Für einen anderen Mandanten öffne dessen Prozess aus der Übersicht.",
    ],
  ] as const)("say which one they search (%s, %s)", async (locale, onlyTenant, words) => {
    renderList({ locale, data: { ...BY_ROUTE, onlyTenant } })
    expect(await screen.findByText(words)).toBeDefined()
  })

  it("say nothing where the key holds one tenant, or the list has no conditions", async () => {
    renderList()
    await screen.findByText("ORD-1")
    expect(screen.queryByText(/^Conditions search/)).toBeNull()
    cleanup()
    renderList({ variables: [], data: { ...PLAIN, onlyTenant: "north" } })
    await screen.findByText("ORD-1")
    expect(screen.queryByText(/^Conditions search/)).toBeNull()
  })
})

describe("the business key a list opened on", () => {
  it("takes the focus of the last variable condition removed, standing in for the search", async () => {
    renderList({
      businessKey: "ORD-1",
      data: { ...BY_ROUTE, filters: { businessKey: "ORD-1", variables: [ROUTE] } },
    })
    fireEvent.click(await screen.findByRole("button", { name: 'Remove filter route = "review"' }))
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: 'Remove filter Business key "ORD-1"' }),
    )
  })

  it("stands in for the search, and removing it hands the focus to the search", async () => {
    const calls = renderList({
      businessKey: "ORD-1",
      variables: [],
      data: { ...PLAIN, filters: { businessKey: "ORD-1" } },
    })
    await screen.findByText("ORD-2")
    expect(screen.queryByRole("searchbox")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: 'Remove filter Business key "ORD-1"' }))
    await waitFor(() => expect(calls.at(-1)).not.toHaveProperty("businessKey"))
    const search = await screen.findByRole("searchbox")
    expect(document.activeElement).toBe(search)
  })
})
