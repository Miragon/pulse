// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { VersionPicker } from "./version-picker.js"

// #838 (from #696): an arrow key in the closed picker picked the version it passed, and the web app
// read the screen's numbers anew and wrote a new entry of the page's history on every one. A key
// only shows a version; Enter, a pick from the open list or leaving the picker asks for it. A
// closed select changes its value in the key's own task (Chromium and Firefox on Windows and
// Linux), as these events do here.

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const VERSIONS = WORLD_SCREENS.process.versions

function renderPicker(locale = "en") {
  const picked: string[] = []
  render(
    <LocaleProvider locale={locale}>
      <VersionPicker
        versions={VERSIONS}
        selected="pulse-order:2"
        onPick={(id) => picked.push(id)}
      />
    </LocaleProvider>,
  )
  return { picked, select: screen.getByRole<HTMLSelectElement>("combobox") }
}

/** A key on the closed select: the browser changes its value in the key's own task. */
function keyTo(select: HTMLSelectElement, key: string, value: string) {
  fireEvent.keyDown(select, { key })
  fireEvent.change(select, { target: { value } })
}

/** Past the key's own task: what a later change of the select would arrive in. */
const nextTask = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

describe("the version picker asks for a version a key only passed on a commit (#838)", () => {
  it("an arrow shows the next version and asks for none; Enter asks for it once", async () => {
    const { picked, select } = renderPicker()
    select.focus()
    keyTo(select, "ArrowDown", "pulse-order:1")
    await nextTask()
    expect(select.value).toBe("pulse-order:1")
    expect(picked).toEqual([])
    fireEvent.keyDown(select, { key: "Enter" })
    fireEvent.blur(select)
    expect(picked).toEqual(["pulse-order:1"])
    expect(select.value).toBe("pulse-order:1")
  })

  it("leaving the picker asks for the version a key showed, Escape for none", async () => {
    const { picked, select } = renderPicker()
    keyTo(select, "End", "pulse-order:1")
    fireEvent.keyDown(select, { key: "Escape" })
    expect(select.value).toBe("pulse-order:2")
    fireEvent.blur(select)
    expect(picked).toEqual([])
    keyTo(select, "ArrowDown", "pulse-order:1")
    await nextTask()
    fireEvent.blur(select)
    expect(picked).toEqual(["pulse-order:1"])
  })

  it("a pick from the open list arrives in a task of its own and asks at once", async () => {
    const { picked, select } = renderPicker()
    fireEvent.keyDown(select, { key: " " })
    await nextTask()
    fireEvent.change(select, { target: { value: "pulse-order:1" } })
    expect(picked).toEqual(["pulse-order:1"])
  })

  it("says how it picks: its description names Enter, in German too", () => {
    const description = (select: HTMLSelectElement) =>
      document.getElementById(select.getAttribute("aria-describedby") ?? "")?.textContent
    expect(description(renderPicker().select)).toBe(
      "Choose a version, then press Enter to show it.",
    )
    cleanup()
    expect(description(renderPicker("de").select)).toBe(
      "Wähl eine Version und drück Enter, um sie zu zeigen.",
    )
  })

  it("keeps its name apart from its description", () => {
    const { select } = renderPicker()
    expect(screen.getByLabelText("Version")).toBe(select)
  })
})
