// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { useHostChrome, type ViewComponent } from "@miragon/pulse-widget-shell/widgets"
import { WIDE } from "../src/screens/use-wide.js"
import { engineList, start, stopPage } from "./page.test-support.js"

/**
 * The drawer of the page's navigation under 64rem (#696 F142): it closes as the page moves (Back,
 * Forward), the focus on the new view's heading, and as the window grows to 64rem, where the
 * navigation stands beside the view; closing hands the focus back to the menu that opened it, else
 * to the page's menu that shows, else to the navigation's entry of the place, never the body. In
 * the browser: test:web's drawer.spec.ts.
 */

/** The window's width as the page's media query reads it, which a test grows to 64rem. */
let wide = false
const changes = new Set<() => void>()

beforeEach(() => {
  wide = false
  changes.clear()
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === WIDE && wide
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => changes.add(listener),
    removeEventListener: (_type: string, listener: () => void) => changes.delete(listener),
  })) as unknown as typeof window.matchMedia
})

afterEach(stopPage)

/** A view as the cockpit is on a page with chrome: its bar with the page's menu first, its heading. */
const Placed: ViewComponent<{ args: Record<string, unknown> }> = ({ data }) => {
  const chrome = useHostChrome()
  return (
    <main>
      <div data-slot="view-bar">
        {chrome?.menu}
        <h1>{`${String(data.args.view)} ${String(data.args.engine)}`}</h1>
      </div>
    </main>
  )
}
const PLACED = { views: { engine_open_cockpit: Placed as ViewComponent } }

function server() {
  return {
    call: ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) =>
      name === "engine_list_engines"
        ? Response.json(
            engineList({ engines: [{ id: "prod-a", environment: "prod", dialect: "c7" }] }),
          )
        : Response.json({
            result: {
              content: [{ type: "text", text: "{}" }],
              structuredContent: { args, engines: [{ id: "prod-a" }] },
            },
          }),
  }
}

/** The page's menus, the view bar's first, then the page's own row's. */
const menus = () => screen.getAllByRole("button", { name: "Menu" })

/** Opens the drawer from `menu`, as a click does. */
async function openFrom(menu: HTMLElement): Promise<HTMLElement> {
  menu.focus()
  await act(async () => fireEvent.click(menu))
  return screen.getByRole("dialog", { name: "Pulse" })
}

/** The drawer closed, its exit run out. */
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

describe("the drawer under 64rem", () => {
  it("closes as Back moves the page, the focus on the new view's heading", async () => {
    const env = await start("/app/engines/prod-a/jobs", server(), PLACED)
    await screen.findByRole("heading", { level: 1, name: "jobs prod-a" })
    await openFrom(menus()[0])

    await env.browser.back("/app/engines/prod-a/instances")

    await closed()
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "process-instances prod-a",
    })
    await waitFor(() => expect(document.activeElement).toBe(heading))
  })

  it("closes as the window grows to 64rem, the focus on the navigation's entry of the place", async () => {
    await start("/app/engines/prod-a/jobs", server(), PLACED)
    await screen.findByRole("heading", { level: 1, name: "jobs prod-a" })
    const all = menus()
    await openFrom(all[0])

    // From 64rem on the stylesheet hides every menu (`lg:hidden`) and shows the side.
    wide = true
    for (const menu of all) menu.style.display = "none"
    await act(async () => {
      for (const change of changes) change()
    })

    await closed()
    const side = document.querySelector<HTMLElement>("[data-slot=page-side]")!
    const jobs = within(side).getByRole("link", { name: "Jobs" })
    expect(jobs.getAttribute("aria-current")).toBe("page")
    await waitFor(() => expect(document.activeElement).toBe(jobs))
  })

  it("gives the focus to the page's menu that shows where the one that opened it shows no more", async () => {
    await start("/app/engines/prod-a/jobs", server(), PLACED)
    await screen.findByRole("heading", { level: 1, name: "jobs prod-a" })
    const [bar, row] = menus()
    const drawer = await openFrom(row)

    // The view's bar showed, which hides the page's own row (its stylesheet's `group-has`).
    row.style.display = "none"
    await act(async () => fireEvent.keyDown(drawer, { key: "Escape" }))

    await closed()
    await waitFor(() => expect(document.activeElement).toBe(bar))
  })
})
