// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { viewRouteOf } from "../src/router/routes.js"
import { CopyLinkButton } from "../src/screens/screen-chrome.js"

/**
 * Copy link, the bar's action of each of the page's own screens (step 25 of #670: the engine
 * screen, the process screen, the instance screen and the search, each over `ScreenActions` or the
 * search's bar): it copies the screen's address with its state as the address bar shows it, which
 * the router keeps canonical, and a link copied opens the same screen in the same state again.
 */

const writeText = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
})

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

function renderButton(locale = "en") {
  render(
    <TestViewHost tools={{}} locale={locale} writes={false} followUp="none" startPage="/app">
      <CopyLinkButton />
    </TestViewHost>,
  )
}

/** Every screen's address with a state of its own: a filter, a version and a filter, a tab, a text. */
const ADDRESSES = [
  "/app/engines/prod-a?scope=incident&q=invoice",
  "/app/engines/prod-a/processes/invoice?version=2&scope=incident&key=INV-42",
  "/app/engines/prod-a/instances/pi-1?tab=variables",
  "/app/engines/prod-a/instances/pi-1/incidents/inc-1",
  "/app/search?q=ORD-1003",
] as const

describe("Copy link", () => {
  it.each(ADDRESSES)(
    "copies %s whole, which opens the same screen in the same state again",
    async (address) => {
      window.history.replaceState(null, "", address)
      renderButton()

      fireEvent.click(screen.getByRole("button", { name: "Copy link" }))

      expect(await screen.findByText("Copied the link")).toBeTruthy()
      const copied = new URL(writeText.mock.calls[0]?.[0] ?? "")
      expect(`${copied.pathname}${copied.search}`).toBe(address)
      const route = viewRouteOf({ pathname: copied.pathname, search: copied.search })
      expect(route.url).toBe(address)
      expect(route.screen).toBeDefined()
    },
  )

  it("says so where the browser refuses the clipboard, and speaks German", async () => {
    writeText.mockRejectedValue(new Error("denied"))
    window.history.replaceState(null, "", ADDRESSES[0])
    renderButton("de")

    fireEvent.click(screen.getByRole("button", { name: "Link kopieren" }))

    expect(await screen.findByText("Link nicht kopiert")).toBeTruthy()
  })
})
