// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ENGINE_SCREEN_FEED } from "../src/screens/engine/engine-feed.js"
import { ENGINE_VERDICT_FEED } from "../src/screens/engine/verdict-feed.js"
import { StartScreen } from "../src/screens/start/start-screen.js"

/**
 * The start page's way to the incident screen over every engine (#671 S8, the design's 2.2): its
 * bar's Incidents after the Refresh, a link of the page to `/app/incidents` in a new entry, there
 * whether an engine holds an open incident or none (the way the navigation's drawer hides under
 * 64rem, which carries no count either), from the engine list's answer on as the Refresh; German.
 */

afterEach(cleanup)

const LIST = {
  engines: [
    { id: "prod-a", dialect: "c7" },
    { id: "c8-eu", dialect: "c8" },
  ],
}

/** The kit world's engine screen under `engine`'s name, its processes' open incidents as given. */
const worldOn = (engine: string, quiet: boolean) => ({
  ...WORLD_SCREENS.engine,
  engine,
  processes: WORLD_SCREENS.engine.processes.map((process) =>
    quiet ? { ...process, withIncident: 0, incidents: 0 } : process,
  ),
  webApp: null,
})

function renderStart({ quiet = false, locale = "en" }: { quiet?: boolean; locale?: string } = {}) {
  const navigate = vi.fn<(url: string) => void>()
  render(
    <TestViewHost
      tools={{
        engine_list_engines: LIST,
        [ENGINE_SCREEN_FEED]: ({ engine }: { engine: string }) => worldOn(engine, quiet),
        [ENGINE_VERDICT_FEED]: { status: quiet ? "ok" : "warning" },
      }}
      locale={locale}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <StartScreen navigate={navigate} replace={vi.fn<(url: string) => void>()} />
    </TestViewHost>,
  )
  return { navigate }
}

/** The start page's bar, once its heading shows. */
const bar = async (title = "All engines") =>
  (await screen.findByRole("heading", { level: 1, name: title })).closest<HTMLElement>(
    "[data-slot=view-bar]",
  )!

/** The bar's actions, by their names, in their order. */
const actionsOf = (shown: HTMLElement) =>
  Array.from(
    shown.querySelectorAll<HTMLElement>(
      "[data-slot=view-bar-actions] a, [data-slot=view-bar-actions] button",
    ),
    (action) => action.textContent.trim(),
  )

describe("the start page's way to every engine's incidents", () => {
  it.each([
    ["an engine holds an open incident", false],
    ["no engine holds one", true],
  ])("opens the incident screen from its bar after the Refresh where %s", async (_, quiet) => {
    const { navigate } = renderStart({ quiet })
    const shown = await bar()
    const link = await within(shown).findByRole("link", { name: "Incidents" })
    expect(link.getAttribute("href")).toBe("/app/incidents")
    expect(actionsOf(shown)).toEqual(["Refresh", "Incidents"])
    fireEvent.click(link)
    expect(navigate).toHaveBeenCalledWith("/app/incidents")
  })

  it("leaves a click with Ctrl or the middle button to the browser", async () => {
    const { navigate } = renderStart()
    const link = await within(await bar()).findByRole("link", { name: "Incidents" })
    fireEvent.click(link, { ctrlKey: true })
    fireEvent.click(link, { button: 1 })
    expect(navigate).not.toHaveBeenCalled()
  })

  it("names the way in German", async () => {
    renderStart({ locale: "de" })
    const link = await within(await bar("Alle Engines")).findByRole("link", { name: "Incidents" })
    expect(link.getAttribute("href")).toBe("/app/incidents")
  })
})
