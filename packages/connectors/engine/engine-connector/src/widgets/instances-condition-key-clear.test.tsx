// @vitest-environment happy-dom
/**
 * The condition entry's key gives its list back (#980): the browser's list offers only the names
 * that hold what the key holds, so a picked name hides the others. A clear button in place of the
 * list's arrow, there while the key holds text, empties it back to the business key, its search
 * beside it, and hands the focus to the key; the key's text is selected as it takes the focus, so
 * typing replaces it.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_PROCESS_INSTANCES_DATA, ENGINE_SCREEN_VARIABLE_NAMES_DATA } from "../tool-names.js"
import type { ProcessInstancesData } from "../view-models.js"
import { ProcessInstancesView } from "./process-instances/list.js"

afterEach(cleanup)

const PAGE: ProcessInstancesData = {
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  namesDefinitionId: "pulse-order:2:v2",
  totalCount: 0,
  returnedCount: 0,
  allCount: 0,
  withIncidentCount: 0,
  suspendedCount: 0,
  instances: [],
  filters: {},
  fetchedAt: "2026-11-30T10:00:00.000Z",
  engineId: "shop",
}

function renderList(locale: "en" | "de" = "en") {
  render(
    <TestViewHost
      locale={locale}
      tools={{
        [ENGINE_PROCESS_INSTANCES_DATA]: () => PAGE,
        [ENGINE_SCREEN_VARIABLE_NAMES_DATA]: () => ({
          definitionId: "pulse-order:2:v2",
          names: ["orderId", "amount"],
          refused: [],
        }),
      }}
    >
      <ProcessInstancesView data={PAGE} processDefinitionKey="pulse-order" engine="shop" />
    </TestViewHost>,
  )
}

const keyInput = () =>
  screen.getByRole<HTMLInputElement>("combobox", { name: "Search or filter by" })
const clearButton = () => screen.queryByRole("button", { name: "Clear key" })

/** Opens the key's list and picks `name` from it, as the browser's popup sets it. */
async function pickName(name: string) {
  keyInput().focus()
  fireEvent.click(keyInput())
  await waitFor(() =>
    expect(document.querySelector("datalist option[value=amount]")).not.toBeNull(),
  )
  fireEvent.change(keyInput(), { target: { value: name } })
}

describe("the condition entry's clear key", () => {
  it("is not there while the key is the business key, empty", () => {
    renderList()
    expect(keyInput().value).toBe("")
    expect(clearButton()).toBeNull()
  })

  it("stands in place of the list's arrow, which the key shows while it is empty", async () => {
    // The browser's arrow, hidden while the key holds text, the key keeping its width.
    const arrowHidden = () =>
      keyInput().classList.contains("[&::-webkit-calendar-picker-indicator]:hidden!")
    renderList()
    expect(arrowHidden()).toBe(false)
    await pickName("amount")
    expect(arrowHidden()).toBe(true)
    expect(keyInput().classList.contains("w-40")).toBe(true)
    // In the key's box, on its right edge.
    const box = clearButton()!.closest("span.absolute")
    expect(box?.classList.contains("inset-0")).toBe(true)
    expect(box?.parentElement?.contains(keyInput())).toBe(true)
  })

  it("empties the key and hands it the focus, whose list offers every name again", async () => {
    renderList()
    await pickName("amount")
    fireEvent.click(clearButton()!)
    expect(keyInput().value).toBe("")
    expect(document.activeElement).toBe(keyInput())
    const offered = [...document.querySelectorAll<HTMLOptionElement>("datalist option")]
    expect(offered.map((option) => option.value)).toEqual(["businessKey", "orderId", "amount"])
  })

  it("brings the key back to the business key, its search beside it", async () => {
    renderList()
    await pickName("amount")
    expect(screen.getByRole("combobox", { name: "Operator" })).toBeDefined()
    fireEvent.click(clearButton()!)
    expect(screen.queryByRole("combobox", { name: "Operator" })).toBeNull()
    expect(screen.getByRole("searchbox")).toBeDefined()
    expect(clearButton()).toBeNull()
  })

  it("is the next stop after the key, a native button Enter and Space press", async () => {
    renderList()
    await pickName("amount")
    const button = clearButton()!
    // The tab order: the key, then its clear button, then the operator.
    const stops = [...document.querySelectorAll<HTMLElement>("input, select, button")].filter(
      (stop) => stop.tabIndex >= 0 && !stop.hasAttribute("disabled"),
    )
    const at = stops.indexOf(keyInput())
    expect(stops[at + 1]).toBe(button)
    expect(stops[at + 2]).toBe(screen.getByRole("combobox", { name: "Operator" }))
    // A button element of type button: the browser presses it on Enter and Space, as on a click.
    expect(button.tagName).toBe("BUTTON")
    expect(button.getAttribute("type")).toBe("button")
  })

  it("selects the key's text as it takes the focus, so typing replaces it", async () => {
    renderList()
    await pickName("amount")
    keyInput().blur()
    fireEvent.focus(keyInput())
    expect([keyInput().selectionStart, keyInput().selectionEnd]).toEqual([0, "amount".length])
  })

  it("is named in German", async () => {
    renderList("de")
    const key = screen.getByRole<HTMLInputElement>("combobox", { name: "Suchen oder filtern nach" })
    key.focus()
    fireEvent.change(key, { target: { value: "amount" } })
    expect(screen.getByRole("button", { name: "Schlüssel zurücksetzen" })).toBeDefined()
  })
})
