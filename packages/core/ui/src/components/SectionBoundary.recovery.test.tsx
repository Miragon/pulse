// @vitest-environment happy-dom
import { useEffect, useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { UI_MESSAGES } from "../locale/ui-messages.js"
import { SectionState, SectionStateGroup, type SectionStateValue } from "./SectionState.js"

/**
 * How a section whose content threw comes back, and what it keeps meanwhile: focus that was in
 * the content moves to the section's region (WCAG 2.4.3), a later answer (`answeredAt`) tries the
 * content again (an equal one included, since the content's own state may have thrown), and a try
 * that fails again keeps the failure's one box, so it is not announced twice and its group does
 * not churn.
 */

const en = UI_MESSAGES.en.sectionState

beforeEach(() => {
  // React reports every error a boundary catches on the console: expected here.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

interface Answer {
  readonly rows?: readonly string[]
}

/** The section's content: a row list that throws on an answer without rows or once expanded. */
function Rows({ answer }: { readonly answer: Answer }) {
  const [expanded, setExpanded] = useState(false)
  if (answer.rows === undefined) throw new TypeError("no rows")
  if (expanded) throw new TypeError("an expanded row reads a field the answer lacks")
  return (
    <button type="button" onClick={() => setExpanded(true)}>
      Expand {answer.rows.join(", ")}
    </button>
  )
}

function Tile({ state }: { readonly state: SectionStateValue<Answer> }) {
  return (
    <section aria-label="Orders">
      <SectionState state={state} onRetry={() => undefined}>
        {(answer) => <Rows answer={answer} />}
      </SectionState>
    </section>
  )
}

const ROWS: Answer = { rows: ["a", "b"] }
const regionOf = () =>
  screen.getByRole("region", { name: "Orders" }).querySelector<HTMLElement>("[data-slot]")
const boxes = () => document.querySelectorAll("[data-slot='error-state']")
const expand = () => screen.getByRole("button", { name: /^Expand/ })

describe("SectionState: focus in content that throws", () => {
  it("moves to the section's region when new data makes the focused content throw", () => {
    const { rerender } = render(<Tile state={{ data: ROWS }} />)
    expand().focus()
    rerender(<Tile state={{ data: {} }} />)
    expect(regionOf()?.textContent).toContain(en.renderFailed)
    expect(document.activeElement).toBe(regionOf())
  })

  it("moves to the section's region when the content's own click throws", () => {
    render(<Tile state={{ data: ROWS }} />)
    expand().focus()
    fireEvent.click(expand())
    expect(regionOf()?.textContent).toContain(en.renderFailed)
    expect(document.activeElement).toBe(regionOf())
  })
})

describe("SectionState: a later answer over the failure", () => {
  it("tries the content again on an equal answer, so a failure of its own state goes", () => {
    const { rerender } = render(<Tile state={{ data: ROWS, answeredAt: 1 }} />)
    fireEvent.click(expand())
    expect(regionOf()?.textContent).toContain(en.renderFailed)
    rerender(<Tile state={{ data: ROWS, answeredAt: 1, loading: true }} />)
    // While the read runs the failure stays, its region busy.
    expect(regionOf()?.textContent).toContain(en.renderFailed)
    expect(regionOf()?.getAttribute("aria-busy")).toBe("true")
    rerender(<Tile state={{ data: ROWS, answeredAt: 2 }} />)
    expect(regionOf()?.getAttribute("data-state")).toBe("ready")
    expect(expand().textContent).toBe("Expand a, b")
    expect(boxes()).toHaveLength(0)
  })

  it("keeps the failure's one box where the content throws on the answer again", () => {
    const odd: Answer = {}
    const { rerender } = render(<Tile state={{ data: odd, answeredAt: 1 }} />)
    const [box] = boxes()
    rerender(<Tile state={{ data: odd, answeredAt: 1, loading: true }} />)
    rerender(<Tile state={{ data: odd, answeredAt: 2 }} />)
    rerender(<Tile state={{ data: {}, answeredAt: 3 }} />)
    expect(boxes()).toHaveLength(1)
    // The same element: a live region that stays is not announced again.
    expect(boxes()[0]).toBe(box)
    expect(regionOf()?.getAttribute("data-state")).toBe("error")
  })
})

describe("SectionState: data derived anew on every render", () => {
  it("keeps the failure's one box and its group's report while each try fails alike", () => {
    vi.useFakeTimers()
    const reports = vi.fn()
    function Page() {
      const [tick, setTick] = useState(0)
      useEffect(() => {
        const id = setInterval(() => setTick((last) => last + 1), 10)
        return () => clearInterval(id)
      }, [])
      // A page that maps its answer inline hands a new object on every render.
      const derived: Answer = {}
      reports(tick)
      return (
        <SectionStateGroup>
          <Tile state={{ data: derived }} />
          <section aria-label="Twin">
            <SectionState state={{ data: {} }} onRetry={() => undefined}>
              {(answer) => <Rows answer={answer} />}
            </SectionState>
          </section>
        </SectionStateGroup>
      )
    }
    render(<Page />)
    const seen = new Set<Element>()
    for (let i = 0; i < 5; i++) {
      act(() => {
        vi.advanceTimersByTime(10)
      })
      for (const box of boxes()) seen.add(box)
      expect(screen.getByRole("region", { name: "Twin" }).textContent).toBe(en.sameRenderFailure)
    }
    expect(reports.mock.calls.length).toBeGreaterThan(5)
    expect(seen.size).toBe(1)
  })
})
