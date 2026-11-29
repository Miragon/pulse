// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_JOBS_DATA } from "../../tool-names.js"
import { boot, ENGINES, JOBS_DATA, renderCockpitOn } from "./app.test-support.js"

// F109 (#696): an arrow key in the closed engine select switched the engine at once, and the switch,
// a navigation, pulled focus to the new view's heading while the reader was still looking through
// the engines. A key only shows an engine and Enter switches to it; a pick from the open list
// switches at once; leaving the select shows the open engine again. A closed select changes its
// value in the key's own task (Chromium and Firefox on Windows and Linux), as these events do here;
// the native select itself is test:host's (`engine-switch.spec.ts`).

let queryClient = createTestQueryClient()

afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

function renderJobs() {
  const view = renderCockpitOn(queryClient, boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
  const select = screen.getByLabelText<HTMLSelectElement>("Selected engine")
  return { ...view, select }
}

/** A key on the closed select: the browser changes its value in the key's own task. */
function keyToEngine(select: HTMLSelectElement, key: string, engine: string) {
  fireEvent.keyDown(select, { key })
  fireEvent.change(select, { target: { value: engine } })
}

/** Past the key's own task: what a later change of the select would arrive in. */
const nextTask = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

const heading = () => screen.getByRole("heading", { level: 1 })

describe("the engine switch changes engines on a commit only (F109)", () => {
  it("an arrow in the closed select shows the next engine, switches nothing and keeps the focus", async () => {
    const { reads, select } = renderJobs()
    await waitFor(() => expect(heading().textContent).toBe("prod-a · Jobs"))
    select.focus()
    keyToEngine(select, "ArrowDown", "prod-b")
    await nextTask()
    expect(select.value).toBe("prod-b")
    expect(heading().textContent).toBe("prod-a · Jobs")
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
    expect(document.activeElement).toBe(select)
  })

  it("Enter switches to the engine shown, and focus moves to the new view's heading, which names it", async () => {
    const { reads, select } = renderJobs()
    select.focus()
    keyToEngine(select, "ArrowDown", "prod-b")
    await nextTask()
    fireEvent.keyDown(select, { key: "Enter" })
    await waitFor(() =>
      expect(reads(ENGINE_JOBS_DATA)).toEqual([expect.objectContaining({ engine: "prod-b" })]),
    )
    await waitFor(() => expect(document.activeElement).toBe(heading()))
    expect(heading().textContent).toBe("prod-b · Jobs")
    expect(select.value).toBe("prod-b")
  })

  it("leaving the select, or Escape, shows the open engine again and switches nothing", async () => {
    const { reads, select } = renderJobs()
    select.focus()
    keyToEngine(select, "ArrowDown", "prod-b")
    fireEvent.blur(select)
    await nextTask()
    expect(select.value).toBe("prod-a")
    keyToEngine(select, "End", "prod-b")
    fireEvent.keyDown(select, { key: "Escape" })
    await nextTask()
    expect(select.value).toBe("prod-a")
    fireEvent.keyDown(select, { key: "Enter" })
    await nextTask()
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
  })

  it("a letter whose character arrives in a task apart from its keydown only shows its engine", async () => {
    const { reads, select } = renderJobs()
    await waitFor(() => expect(heading().textContent).toBe("prod-a · Jobs"))
    select.focus()
    // The OS's key down, then its character a task later: Chromium looks the letter up on the
    // character (keypress) and changes the closed select there.
    fireEvent.keyDown(select, { key: "p" })
    await nextTask()
    fireEvent.keyPress(select, { key: "p", charCode: 112 })
    fireEvent.change(select, { target: { value: "prod-b" } })
    await nextTask()
    expect(select.value).toBe("prod-b")
    expect(heading().textContent).toBe("prod-a · Jobs")
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
    expect(document.activeElement).toBe(select)
  })

  it("a pick from the open list arrives in a task of its own and switches at once", async () => {
    const { reads, select } = renderJobs()
    select.focus()
    fireEvent.keyDown(select, { key: " " })
    await nextTask()
    fireEvent.change(select, { target: { value: "prod-b" } })
    await waitFor(() =>
      expect(reads(ENGINE_JOBS_DATA)).toEqual([expect.objectContaining({ engine: "prod-b" })]),
    )
    await waitFor(() => expect(heading().textContent).toBe("prod-b · Jobs"))
  })

  it("says how it switches: its description names Enter", () => {
    const { select } = renderJobs()
    const described = select.getAttribute("aria-describedby") ?? ""
    expect(document.getElementById(described)?.textContent).toBe(
      "Choose an engine, then press Enter to switch to it.",
    )
  })
})
