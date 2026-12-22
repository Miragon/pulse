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
 * several tenants search one, which stands under the bar with the way to another.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { VariableConditionData } from "@miragon/pulse-screens"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../tool-names.js"
import type { ProcessInstancesData } from "../view-models.js"
import { ProcessInstancesView } from "./process-instances/list.js"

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

/** The list over `data`, opened on `businessKey` and `variables`, its feed's calls recorded. */
function renderList({
  data = BY_ROUTE,
  feed = () => PLAIN,
  businessKey,
  variables = [ROUTE],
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
      <ProcessInstancesView
        data={data}
        processDefinitionKey="pulse-order"
        engine="shop"
        dialect="c7"
        variables={variables}
        {...(businessKey === undefined ? {} : { businessKey })}
      />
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

  it("words each value as it compares: text quoted, a typed one as it is", async () => {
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
      "dueAt < 2026-03-15T10:00:00Z",
      'note passt zu "x*"',
      "gift = null",
    ]) {
      expect(await screen.findByRole("button", { name: `Filter ${label} entfernen` })).toBeDefined()
    }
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
