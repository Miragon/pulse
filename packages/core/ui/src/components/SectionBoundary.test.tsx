// @vitest-environment happy-dom
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LocaleProvider } from "../locale/locale-provider.js"
import type { SectionFailure } from "../locale/page-errors.js"
import { UI_MESSAGES } from "../locale/ui-messages.js"
import { SectionState, SectionStateGroup, type SectionStateValue } from "./SectionState.js"

/**
 * A section whose content throws on its data fails alone: SectionState's boundary says the
 * failure in the section's place, in the read's words for it (`state.renderFailure`) or the
 * kit's, the thrown text under Details and no Try again, while every other section keeps its
 * content and the page its one h1 and its focus. Other data renders the content anew.
 */

const en = UI_MESSAGES.en
const de = UI_MESSAGES.de
const BROKEN = "Cannot read properties of undefined (reading 'running')"
const UNAVAILABLE: SectionFailure = { title: "Pulse doesn't answer", hint: "Try again." }

beforeEach(() => {
  // React reports every error a boundary catches on the console: expected here.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

interface Answer {
  readonly now?: { readonly running: number }
}

/** The section's content: it reads `now.running`, which an answer without `now` lacks. */
function Running({ answer }: { readonly answer: Answer }) {
  if (answer.now === undefined) throw new TypeError(BROKEN)
  return <output>{answer.now.running}</output>
}

function Tile({
  name,
  state,
}: {
  readonly name: string
  readonly state: SectionStateValue<Answer>
}) {
  return (
    <section aria-label={name}>
      <SectionState state={state} onRetry={() => undefined}>
        {(answer) => <Running answer={answer} />}
      </SectionState>
    </section>
  )
}

const RUNNING: Answer = { now: { running: 3 } }
const ODD: Answer = {}

const section = (name: string) => screen.getByRole("region", { name })
const boxesOf = (name: string) => section(name).querySelectorAll("[data-slot='error-state']")
const phaseOf = (name: string) =>
  section(name).querySelector("[data-slot='section-state']")?.getAttribute("data-state")

describe("SectionState: content that throws on its data", () => {
  it("fails its section alone, in the kit's words, the thrown text under Details, no Try again", () => {
    render(
      <main>
        <h1>Orders</h1>
        <Tile name="Running" state={{ data: RUNNING }} />
        <Tile name="Odd" state={{ data: ODD }} />
        <Tile name="Also running" state={{ data: { now: { running: 5 } } }} />
      </main>,
    )
    expect(section("Running").textContent).toBe("3")
    expect(section("Also running").textContent).toBe("5")
    expect(phaseOf("Odd")).toBe("error")
    const [box] = boxesOf("Odd")
    expect(box?.getAttribute("data-variant")).toBe("block")
    // The section's own heading and the page's h1 stay the ones: the failure's title is a paragraph.
    expect(box?.querySelector("p")?.textContent).toBe(en.sectionState.renderFailed)
    expect(box?.textContent).toContain(en.sectionState.renderFailedHint)
    expect(box?.querySelector("details pre")?.textContent).toBe(BROKEN)
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Orders"])
  })

  it("says it in German from the kit's catalog", () => {
    render(
      <LocaleProvider locale="de">
        <Tile name="Odd" state={{ data: ODD }} />
      </LocaleProvider>,
    )
    expect(boxesOf("Odd")[0]?.textContent).toContain(de.sectionState.renderFailed)
    expect(boxesOf("Odd")[0]?.textContent).toContain(de.sectionState.renderFailedHint)
  })

  it.each([
    ["a text", "no running count", "no running count"],
    ["an object's message", { message: "no running count" }, "no running count"],
    ["anything else", { reason: "no running count" }, undefined],
    ["an error without words", new Error("  "), undefined],
    ["an error without a message", new Error(), undefined],
  ])("shows %s thrown under Details as it reads, or no Details", (_, thrown, details) => {
    function Throwing(): never {
      // A page may throw anything; typed as an error only for the type checker.
      throw thrown as Error
    }
    render(
      <section aria-label="Odd">
        <SectionState state={{ data: 1 }} onRetry={() => undefined}>
          {() => <Throwing />}
        </SectionState>
      </section>,
    )
    expect(boxesOf("Odd")[0]?.textContent).toContain(en.sectionState.renderFailed)
    expect(section("Odd").querySelector("details pre")?.textContent).toBe(details)
    // The hint never points to Details the box does not show.
    if (details === undefined) expect(section("Odd").textContent).not.toContain("Details")
  })

  it("says it in the read's own words where the read gives them, permanent whatever they say", () => {
    const renderFailure = vi.fn((error: unknown): SectionFailure => ({
      title: "Acme CRM sent an unexpected answer",
      hint: "Whoever published the page can fix it.",
      details: error instanceof Error ? error.message : "",
      permanent: false,
    }))
    render(<Tile name="Odd" state={{ data: ODD, renderFailure }} />)
    expect(renderFailure).toHaveBeenCalledWith(expect.any(TypeError))
    const [box] = boxesOf("Odd")
    expect(box?.querySelector("p")?.textContent).toBe("Acme CRM sent an unexpected answer")
    expect(box?.textContent).toContain("Whoever published the page can fix it.")
    expect(box?.querySelector("details pre")?.textContent).toBe(BROKEN)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says the failure instead of kept data and of a read's failure, until other data comes", () => {
    const { rerender } = render(<Tile name="Odd" state={{ data: ODD, error: UNAVAILABLE }} />)
    expect(boxesOf("Odd")).toHaveLength(1)
    expect(section("Odd").textContent).not.toContain(en.sectionState.kept)
    expect(section("Odd").textContent).toContain(en.sectionState.renderFailed)
    // The same data fails the same way: a read over it changes nothing.
    rerender(<Tile name="Odd" state={{ data: ODD, loading: true }} />)
    expect(section("Odd").textContent).toContain(en.sectionState.renderFailed)
    rerender(<Tile name="Odd" state={{ data: { now: { running: 7 } } }} />)
    expect(phaseOf("Odd")).toBe("ready")
    expect(section("Odd").textContent).toBe("7")
    rerender(<Tile name="Odd" state={{ data: {} }} />)
    expect(section("Odd").textContent).toContain(en.sectionState.renderFailed)
  })

  it("leaves focus where it is: on the page, and on the section whose content then throws", () => {
    function Page() {
      const [answer, setAnswer] = useState<Answer>(RUNNING)
      return (
        <>
          <input aria-label="Process key" />
          <button type="button" onClick={() => setAnswer({})}>
            Read
          </button>
          <Tile name="Odd" state={{ data: answer }} />
        </>
      )
    }
    render(<Page />)
    const key = screen.getByRole("textbox", { name: "Process key" })
    key.focus()
    fireEvent.click(screen.getByRole("button", { name: "Read" }))
    expect(document.activeElement).toBe(key)
    cleanup()
    const { rerender } = render(<Tile name="Odd" state={{ data: RUNNING }} />)
    const region = section("Odd").querySelector<HTMLElement>("[data-slot='section-state']")
    region?.focus()
    rerender(<Tile name="Odd" state={{ data: {} }} />)
    expect(section("Odd").textContent).toContain(en.sectionState.renderFailed)
    expect(document.activeElement).toBe(region)
  })
})

describe("SectionStateGroup: sections whose content throws alike", () => {
  it("say it once, the others a quiet line that they are not shown; a read's failure says its own", () => {
    render(
      <SectionStateGroup>
        <Tile name="First" state={{ data: ODD }} />
        <Tile name="Second" state={{ data: {} }} />
        <Tile name="Unread" state={{ error: UNAVAILABLE }} />
      </SectionStateGroup>,
    )
    expect(boxesOf("First")).toHaveLength(1)
    expect(section("Second").textContent).toBe(en.sectionState.sameRenderFailure)
    expect(boxesOf("Unread")).toHaveLength(1)
    // Only the read's failure can change on a retry.
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      en.common.retry,
    ])
  })

  it("say it once in German too", () => {
    render(
      <LocaleProvider locale="de">
        <SectionStateGroup>
          <Tile name="First" state={{ data: ODD }} />
          <Tile name="Second" state={{ data: {} }} />
        </SectionStateGroup>
      </LocaleProvider>,
    )
    expect(section("Second").textContent).toBe(de.sectionState.sameRenderFailure)
  })
})
