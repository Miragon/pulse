// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceListFilterData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED } from "../src/screens/instance/instance-feed.js"
import { INSTANCES_FEED, PROCESS_SCREEN_FEED } from "../src/screens/process/process-feed.js"
import { ProcessScreen } from "../src/screens/process/process-screen.js"
import { WIDE } from "../src/screens/use-wide.js"
import { reset } from "./bpmn-viewer.test-support.js"

/**
 * The process screen's list where the read of a filter the reader set fails (#696 F9): the filter
 * bar stays with the control that set the filter and its focus, its counts unknown, and the list's
 * place says the failure with Try again, which reads the filter again; the next filter reads with
 * the bar kept too. In the browser: test:web's filter-bar.spec.ts.
 */

vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./bpmn-viewer.test-support.js")).FakeViewer,
}))

beforeEach(() => {
  reset()
  window.matchMedia = ((query: string) => ({
    matches: query === WIDE,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** A refusal of the server as a feed's result says it. */
const refusal = (text: string) => ({ isError: true, content: [{ type: "text", text }] })

/** The screen as the page holds it: its filter the page's, which each pick sets anew. */
function Filtered({ first }: { readonly first: InstanceListFilterData }) {
  const [filter, setFilter] = useState(first)
  return (
    <ProcessScreen
      engine="prod-a"
      process={{ key: "pulse-order" }}
      filter={filter}
      navigate={() => {}}
      onFilter={setFilter}
      onVersion={() => {}}
    />
  )
}

/** The screen over a list feed that fails for the business keys in `failing`. */
function renderScreen(failing: Set<string>) {
  render(
    <TestViewHost
      tools={{
        [PROCESS_SCREEN_FEED]: { ...WORLD_SCREENS.process, webApp: null },
        [INSTANCES_FEED]: (args: { businessKey?: string }) =>
          args.businessKey !== undefined && failing.has(args.businessKey)
            ? refusal("Something unexpected happened")
            : WORLD_SCREENS.instanceList,
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-order:2", bpmnXml: "<definitions/>" },
      }}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <Filtered first={{ scope: "running" }} />
    </TestViewHost>,
  )
}

/** The business key's search of the filter bar, once the list answered. */
const search = () =>
  screen.findByRole<HTMLInputElement>("searchbox", { name: "Search by business key" })

/** Types `text` into the focused search and applies it at once (Enter). */
async function searchFor(field: HTMLInputElement, text: string): Promise<void> {
  field.focus()
  fireEvent.change(field, { target: { value: text } })
  fireEvent.keyDown(field, { key: "Enter" })
  // Its read and TanStack's three retries after a failure, a second, two and four apart.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000)
  })
}

/** Each scope's segment as it reads, its count included. */
const scopes = () =>
  within(screen.getByRole("radiogroup", { name: "Show instances" }))
    .getAllByRole("radio")
    .map((radio) => radio.textContent)

describe("the process screen's list where the read of a filter fails", () => {
  it("keeps the filter bar and the focus in the search, the failure in the list's place with Try again", async () => {
    const failing = new Set(["ORD-9"])
    renderScreen(failing)
    const field = await search()
    expect(scopes()).toEqual(["Running 2", "With incident 1", "Ended 1", "All 3"])

    await searchFor(field, "ORD-9")

    expect(await screen.findByText("The instances couldn't be loaded")).toBeTruthy()
    expect(field.isConnected).toBe(true)
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe("ORD-9")
    expect(scopes()).toEqual([
      "Running —count unknown",
      "With incident —count unknown",
      "Ended —count unknown",
      "All —count unknown",
    ])
    expect(screen.queryByRole("table", { name: "Instances" })).toBeNull()

    failing.clear()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }))
      await vi.advanceTimersByTimeAsync(10)
    })
    await waitFor(() => {
      expect(scopes()).toEqual(["Running 2", "With incident 1", "Ended 1", "All 3"])
    })
    expect(screen.getByRole("table", { name: "Instances" })).toBeTruthy()
    expect(document.activeElement).toBe(field)
  })

  it("keeps the bar while the next filter reads after a failed one, and counts once it answers", async () => {
    renderScreen(new Set(["ORD-9"]))
    const field = await search()
    await searchFor(field, "ORD-9")
    expect(await screen.findByText("The instances couldn't be loaded")).toBeTruthy()

    fireEvent.change(field, { target: { value: "ORD-1" } })
    fireEvent.keyDown(field, { key: "Enter" })

    expect(field.isConnected).toBe(true)
    expect(document.activeElement).toBe(field)
    await waitFor(() => {
      expect(scopes()).toEqual(["Running 2", "With incident 1", "Ended 1", "All 3"])
    })
    expect(screen.queryByText("The instances couldn't be loaded")).toBeNull()
    expect(document.activeElement).toBe(field)
  })
})
