// @vitest-environment happy-dom
/**
 * The cockpit's entry of a variable condition (#980), over the feeds' answers: a key before the
 * search, the business key by default, whose list offers the business key and the ten names the
 * version's newest instances hold most, in the feed's order, and every name that holds what was
 * typed; the names are read once the list is first opened or typed into, of the version the page
 * names, never as Tab passes the key by. A name
 * turns the search into an operator and a value, which Enter adds as a chip that takes the focus,
 * the list reading again by it; Esc goes back to the business key; text in quotes compares as text;
 * an empty value is refused at its field. A list at its dialect's most says so and takes none; a
 * list that names no version offers the business key alone and says why; the names' failure offers
 * Try again while the search still searches; Load more keeps an added condition.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_PROCESS_INSTANCES_DATA, ENGINE_SCREEN_VARIABLE_NAMES_DATA } from "../tool-names.js"
import type { EngineDialect, ProcessInstancesData, VariableConditionData } from "../view-models.js"
import { RoutedInstances } from "./routed-instances.test-support.js"

afterEach(cleanup)

const row = (id: string) => ({
  id,
  businessKey: `ORD-${id}`,
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  version: 2,
  suspended: false,
  hasIncident: false,
  startTime: "2026-11-30T09:15:00.000Z",
})

/** The first page of pulse-order, naming its latest version for the entry's names. */
const PAGE: ProcessInstancesData = {
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  namesDefinitionId: "pulse-order:2:v2",
  totalCount: 2,
  returnedCount: 2,
  allCount: 2,
  withIncidentCount: 0,
  suspendedCount: 0,
  instances: [row("i-1"), row("i-2")],
  filters: {},
  fetchedAt: "2026-11-30T10:00:00.000Z",
  engineId: "shop",
}

/** Twelve names, most held first: the last two only past the first ten. */
const NAMES = [
  "orderId",
  "amount",
  "route",
  "customer",
  "region",
  "priority",
  "channel",
  "currency",
  "paid",
  "note",
  "warehouse",
  "zzRare",
]

interface Shown {
  readonly data?: ProcessInstancesData
  readonly feed?: (args: Record<string, unknown>) => ProcessInstancesData
  readonly names?: (args: Record<string, unknown>) => unknown
  readonly variables?: readonly VariableConditionData[]
  readonly dialect?: EngineDialect
  readonly locale?: "en" | "de"
}

/**
 * The list over `data`, by default the page of the conditions it opened on (`variables`), its
 * feeds' calls recorded: the list's and the names'.
 */
function renderList({
  feed = () => PAGE,
  names = () => ({ definitionId: "pulse-order:2:v2", names: NAMES, refused: [] }),
  variables = [],
  data = { ...PAGE, filters: { variables } },
  dialect = "c7",
  locale = "en",
}: Shown = {}) {
  const calls: Array<Record<string, unknown>> = []
  const nameCalls: Array<Record<string, unknown>> = []
  render(
    <TestViewHost
      locale={locale}
      tools={{
        [ENGINE_PROCESS_INSTANCES_DATA]: (args: Record<string, unknown>) => {
          calls.push(args)
          return feed(args)
        },
        [ENGINE_SCREEN_VARIABLE_NAMES_DATA]: (args: Record<string, unknown>) => {
          nameCalls.push(args)
          return names(args)
        },
      }}
    >
      <RoutedInstances data={data} dialect={dialect} conditions={{ variables }} />
    </TestViewHost>,
  )
  return { calls, nameCalls }
}

const keyInput = () =>
  screen.getByRole<HTMLInputElement>("combobox", { name: "Search or filter by" })

/** What the key's list offers, in order. */
const offered = () =>
  [...document.querySelectorAll<HTMLOptionElement>("datalist option")].map((o) => o.value)

/** Opens the key's list and waits for its names. */
async function openKey() {
  keyInput().focus()
  fireEvent.click(keyInput())
  await waitFor(() => expect(offered()).toContain("orderId"))
}

/** Picks `name` from the key's list, as the browser's popup sets it. */
function pick(name: string) {
  fireEvent.change(keyInput(), { target: { value: name } })
}

describe("the key's list", () => {
  it("reads the names only once opened, of the version the page names", async () => {
    const { nameCalls } = renderList()
    await screen.findByText("ORD-i-1")
    expect(offered()).toEqual(["businessKey"])
    expect(nameCalls).toEqual([])

    await openKey()
    expect(nameCalls).toEqual([{ engine: "shop", definitionId: "pulse-order:2:v2" }])
  })

  it("reads no name as Tab passes the key by, and reads them as an arrow opens the list", async () => {
    const { nameCalls } = renderList()
    keyInput().focus()
    for (const key of ["Tab", "Shift", "Escape", "Enter"]) fireEvent.keyDown(keyInput(), { key })
    fireEvent.keyDown(keyInput(), { key: "Tab", shiftKey: true })
    expect(await screen.findByText("ORD-i-1")).toBeDefined()
    expect(nameCalls).toEqual([])

    fireEvent.keyDown(keyInput(), { key: "ArrowDown" })
    await waitFor(() => expect(nameCalls).toHaveLength(1))
  })

  it("reads the names as the reader types into the key", async () => {
    const { nameCalls } = renderList()
    fireEvent.input(keyInput(), { target: { value: "rou" }, inputType: "insertText" })
    await waitFor(() => expect(offered()).toEqual(["businessKey", "route"]))
    expect(nameCalls).toHaveLength(1)
  })

  it("offers the business key, then the ten names held most, in the feed's order", async () => {
    renderList()
    await openKey()
    expect(offered()).toEqual(["businessKey", ...NAMES.slice(0, 10)])
  })

  it("takes businessKey as the variable's name where the version holds one", async () => {
    renderList({
      names: () => ({
        definitionId: "pulse-order:2:v2",
        names: ["orderId", "businessKey"],
        refused: [],
      }),
    })
    await openKey()
    expect(offered()).toEqual(["orderId", "businessKey"])
    pick("businessKey")
    expect(screen.getByRole("textbox", { name: "Value of businessKey" })).toBeDefined()
  })

  it("finds a name past the first ten by what was typed", async () => {
    renderList()
    await openKey()
    fireEvent.input(keyInput(), { target: { value: "RAR" }, inputType: "insertText" })
    expect(offered()).toEqual(["businessKey", "zzRare"])
    // Typed, not picked: the focus stays in the key.
    expect(document.activeElement).toBe(keyInput())
  })

  it("offers the business key alone where the list names no version, and says why", async () => {
    const { nameCalls } = renderList({ data: { ...PAGE, namesDefinitionId: null } })
    fireEvent.click(keyInput())
    expect(await screen.findByText("Variables filter the list of one process.")).toBeDefined()
    expect(offered()).toEqual(["businessKey"])
    pick("amount")
    expect(screen.queryByRole("combobox", { name: "Operator" })).toBeNull()
    expect(nameCalls).toEqual([])
  })

  it("says a list at its dialect's most takes no more, in words, and offers no variable", async () => {
    const three: VariableConditionData[] = ["a", "b", "c"].map((name) => ({
      name,
      operator: "equals",
      value: "1",
    }))
    renderList({ variables: three })
    fireEvent.click(keyInput())
    const note = await screen.findByText(
      "This list takes at most 3 conditions. Remove one to add another.",
    )
    // It describes the key from under the bar, whose row keeps the controls and chips alone.
    expect(keyInput().getAttribute("aria-describedby")).toBe(note.id)
    expect(note.closest("[data-slot=toolbar]")).toBeNull()
    expect(offered()).toEqual(["businessKey"])
    pick("amount")
    expect(screen.queryByRole("combobox", { name: "Operator" })).toBeNull()
  })

  it("takes a fifth condition off Camunda 7, and words its most in German", async () => {
    const conditions = (count: number): VariableConditionData[] =>
      ["a", "b", "c", "d", "e"]
        .slice(0, count)
        .map((name) => ({ name, operator: "equals", value: "1" }))
    renderList({ dialect: "c8", variables: conditions(4) })
    await openKey()
    expect(offered()).toHaveLength(11)
    cleanup()

    renderList({ dialect: "c8", locale: "de", variables: conditions(5) })
    fireEvent.click(screen.getByRole("combobox", { name: "Suchen oder filtern nach" }))
    expect(
      await screen.findByText(
        "Diese Liste nimmt höchstens 5 Bedingungen. Entferne eine, um eine andere hinzuzufügen.",
      ),
    ).toBeDefined()
  })
})

describe("a variable's condition", () => {
  it("shows an operator and a value once a name is picked, the focus on the value", async () => {
    renderList()
    await openKey()
    pick("amount")
    const operator = screen.getByRole<HTMLSelectElement>("combobox", { name: "Operator" })
    expect([...operator.options].map((o) => o.text)).toEqual(["=", "≠", "matches"])
    expect(operator.value).toBe("equals")
    const value = screen.getByRole("textbox", { name: "Value of amount" })
    expect(document.activeElement).toBe(value)
    expect(screen.queryByRole("searchbox")).toBeNull()
  })

  it("adds the condition on Enter as a chip that takes the focus, the list reading by it", async () => {
    const { calls } = renderList()
    await openKey()
    pick("amount")
    fireEvent.change(screen.getByRole("combobox", { name: "Operator" }), {
      target: { value: "notEquals" },
    })
    const value = screen.getByRole("textbox", { name: "Value of amount" })
    fireEvent.change(value, { target: { value: " 100 " } })
    // Its default prevented: a browser would press the chip that took the focus with this Enter.
    expect(fireEvent.keyDown(value, { key: "Enter" })).toBe(false)

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({
      variables: [{ name: "amount", operator: "notEquals", value: "100" }],
    })
    expect(calls[0]?.variables).toEqual([{ name: "amount", operator: "notEquals", value: "100" }])
    const chip = screen.getByRole("button", { name: "Remove filter amount ≠ 100" })
    expect(document.activeElement).toBe(chip)
    // The key is back on the business key, the search beside it.
    expect(keyInput().value).toBe("")
    expect(screen.getByRole("searchbox")).toBeDefined()
  })

  it("adds by the check too, and sends text in quotes as text, without them", async () => {
    const { calls } = renderList()
    await openKey()
    pick("orderId")
    fireEvent.change(screen.getByRole("textbox", { name: "Value of orderId" }), {
      target: { value: '"1001"' },
    })
    fireEvent.click(screen.getByRole("button", { name: "Add condition" }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.variables).toEqual([
      { name: "orderId", operator: "equals", value: "1001", as: "text" },
    ])
    expect(screen.getByRole("button", { name: 'Remove filter orderId = "1001"' })).toBeDefined()
  })

  it("refuses an empty value at its field and sends nothing", async () => {
    const { calls } = renderList()
    await openKey()
    pick("note")
    const value = screen.getByRole("textbox", { name: "Value of note" })
    fireEvent.keyDown(value, { key: "Enter" })
    expect(value.getAttribute("aria-invalid")).toBe("true")
    const error = screen.getByRole("alert")
    expect(error.textContent).toBe('Enter a value, or "" for empty text.')
    expect(value.getAttribute("aria-describedby")).toBe(error.id)
    expect(calls).toEqual([])

    fireEvent.change(value, { target: { value: '""' } })
    expect(value.getAttribute("aria-invalid")).toBe("false")
    fireEvent.keyDown(value, { key: "Enter" })
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.variables).toEqual([
      { name: "note", operator: "equals", value: "", as: "text" },
    ])
  })

  it("goes back to the business key on Esc, adding nothing", async () => {
    const { calls } = renderList()
    await openKey()
    pick("route")
    const value = screen.getByRole("textbox", { name: "Value of route" })
    fireEvent.change(value, { target: { value: "review" } })
    fireEvent.keyDown(value, { key: "Escape" })
    expect(screen.queryByRole("textbox", { name: "Value of route" })).toBeNull()
    expect(keyInput().value).toBe("")
    expect(document.activeElement).toBe(keyInput())
    expect(screen.getByRole("searchbox")).toBeDefined()
    expect(calls).toEqual([])
  })

  it("keeps an added condition on Load more", async () => {
    const { calls } = renderList({
      dialect: "c8",
      feed: (args) =>
        args.after === undefined
          ? { ...PAGE, next: "cursor-2" }
          : { ...PAGE, instances: [row("i-3")] },
    })
    await openKey()
    pick("route")
    const value = screen.getByRole("textbox", { name: "Value of route" })
    fireEvent.change(value, { target: { value: "review" } })
    fireEvent.keyDown(value, { key: "Enter" })
    fireEvent.click(await screen.findByText("Load more"))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]).toMatchObject({
      after: "cursor-2",
      variables: [{ name: "route", operator: "equals", value: "review" }],
    })
  })
})

describe("the names' failure", () => {
  it("offers Try again under the bar, in the kit's words, and the search still searches", async () => {
    let fail = true
    const { calls } = renderList({
      names: () => {
        if (fail) throw new Error("[503 ProcessEngineException] database gone")
        return { definitionId: "pulse-order:2:v2", names: NAMES, refused: [] }
      },
    })
    fireEvent.click(keyInput())
    const retry = await screen.findByRole("button", { name: "Try again" })
    expect(screen.queryByText(/database gone/, { selector: "h2, p" })).toBeNull()

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ORD-i-2" } })
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ search: "ORD-i-2" }))

    fail = false
    fireEvent.click(retry)
    await waitFor(() => expect(offered()).toContain("orderId"))
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  it("says a version without variables has none", async () => {
    renderList({ names: () => ({ definitionId: "pulse-order:2:v2", names: [], refused: [] }) })
    fireEvent.click(keyInput())
    expect(await screen.findByText("The newest instances hold no variables.")).toBeDefined()
  })
})
