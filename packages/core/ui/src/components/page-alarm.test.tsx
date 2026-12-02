// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { TONE_ICON } from "../lib/tone-utils.js"
import { CountBadge } from "./CountBadge.js"
import { CountFigure } from "./CountFigure.js"
import { AlarmLabel } from "./AlarmLabel.js"
import { StateLabel } from "./StateLabel.js"
import type { PageAlarm } from "./page-alarm.js"

/**
 * A page's own alarm (owner decision K3 of #768): danger or warning with the page's words, on a
 * count, a badge and a state label. Its tone's icon of its own shape (a circled cross for danger,
 * a triangle for warning, as the situations draw them) and its words; the number neutral in the
 * foreground; never green, never a tint, never a filled badge.
 */

afterEach(cleanup)

const TONES = [
  ["danger", "lucide-circle-x"],
  ["warning", "lucide-triangle-alert"],
] as const
/** Any tone as a text colour, a tint or a fill: what a figure and a badge never take. */
const TONED =
  /\b(?:text-(?:success|warning|danger|info)(?:-ink)?|bg-(?:success|warning|danger|info|destructive)(?:-soft)?)\b/
const late = (tone: PageAlarm["tone"]): PageAlarm => ({ tone, label: "Past the delivery date" })
const slot = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[data-slot="${name}"]`)!
/** The markup without its icons, whose stroke is the one place a tone's colour may stand. */
const withoutIcons = (element: Element) => element.outerHTML.replace(/<svg[\s\S]*?<\/svg>/g, "")

describe("CountFigure with a page's alarm", () => {
  it.each(TONES)(
    "%s: its 16 px icon before the figure, its words after it and in the title",
    (tone, glyph) => {
      const { container } = render(<CountFigure alarm={late(tone)}>12</CountFigure>)
      const figure = slot(container, "count-figure")
      expect(figure.getAttribute("data-tone")).toBe(tone)
      const icon = figure.querySelector("svg")!
      expect(icon.getAttribute("class")).toContain(glyph)
      expect(icon.getAttribute("class")).toContain(TONE_ICON[tone])
      expect(icon.getAttribute("width")).toBe("16")
      expect(icon.getAttribute("aria-hidden")).toBe("true")
      expect(figure.textContent).toBe("12Past the delivery date")
      expect(figure.querySelector(".sr-only")?.textContent).toBe("Past the delivery date")
      expect(figure.getAttribute("title")).toBe("Past the delivery date")
      expect(withoutIcons(figure)).not.toMatch(TONED)
    },
  )

  it("draws a situation as before: its words read, no title", () => {
    const { container } = render(
      <CountFigure situation="openIncident" label="Has open incidents">
        3
      </CountFigure>,
    )
    expect(slot(container, "count-figure").getAttribute("title")).toBeNull()
  })
})

describe("CountBadge with a page's alarm", () => {
  it.each(TONES)(
    "%s: its 12 px icon before the plain number, its words after the badge's",
    (tone, glyph) => {
      const { container } = render(
        <CountBadge count={12} label="12 shipments" alarm={late(tone)} />,
      )
      const pill = slot(container, "count-badge")
      expect(pill.getAttribute("data-tone")).toBe(tone)
      const icon = pill.querySelector("svg")!
      expect(icon.getAttribute("class")).toContain(glyph)
      expect(icon.getAttribute("class")).toContain(TONE_ICON[tone])
      expect(icon.getAttribute("width")).toBe("12")
      expect(pill.getAttribute("class")).toContain("bg-raised")
      expect(pill.getAttribute("class")).toContain("text-foreground")
      expect(withoutIcons(pill)).not.toMatch(TONED)
      expect([...pill.querySelectorAll(".sr-only")].map((words) => words.textContent)).toEqual([
        "12 shipments",
        "Past the delivery date",
      ])
      expect(pill.getAttribute("title")).toBe("12 shipments\nPast the delivery date")
    },
  )

  it("stays a plain pill on a diagram and as a button: a filled badge is the diagram's situations' alone", () => {
    const filled = { alarm: late("danger"), diagram: true } as unknown as { alarm: PageAlarm }
    const onClick = vi.fn()
    const { container } = render(
      <CountBadge count={3} label="3 shipments" {...filled} onClick={onClick} />,
    )
    const button = slot(container, "count-badge")
    expect(button.tagName).toBe("BUTTON")
    expect(button.getAttribute("class")).toContain("bg-raised")
    expect(withoutIcons(button)).not.toMatch(TONED)
    expect(button.getAttribute("title")).toBe("3 shipments\nPast the delivery date")
  })
})

describe("AlarmLabel", () => {
  it.each(TONES)(
    "%s: its 16 px icon in its tone and the page's words in the foreground",
    (tone, glyph) => {
      const { container } = render(<AlarmLabel alarm={late(tone)} />)
      const label = slot(container, "alarm-label")
      expect(label.getAttribute("data-tone")).toBe(tone)
      expect(label.textContent).toBe("Past the delivery date")
      expect(label.getAttribute("title")).toBe("Past the delivery date")
      const icon = label.querySelector("svg")!
      expect(icon.getAttribute("class")).toContain(glyph)
      expect(icon.getAttribute("class")).toContain(TONE_ICON[tone])
      expect(icon.getAttribute("width")).toBe("16")
      expect(label.querySelector("span")?.getAttribute("class")).toContain("text-foreground")
      expect(label.getAttribute("class")).not.toMatch(/\b(border|rounded|bg-)/)
    },
  )

  it.each([
    ["sm", "@max-sm:sr-only"],
    ["md", "@max-md:sr-only"],
  ] as const)(
    "iconOnlyBelow %s: narrow, the icon alone, the words read and in the title",
    (below, query) => {
      const { container } = render(<AlarmLabel alarm={late("warning")} iconOnlyBelow={below} />)
      const label = slot(container, "alarm-label")
      expect(label.querySelector("span")?.getAttribute("class")).toContain(query)
      expect(label.querySelector("svg")?.getAttribute("class")).not.toContain("sr-only")
      expect(label.getAttribute("title")).toBe("Past the delivery date")
    },
  )

  it("draws as a StateLabel does, its own slot and no state of the engine's", () => {
    const alarm = renderToStaticMarkup(<AlarmLabel alarm={{ tone: "danger", label: "SLA" }} />)
    const state = renderToStaticMarkup(<StateLabel state="incident">SLA</StateLabel>)
    const shape = (html: string) => html.replace(/ data-(?:slot|state)="[^"]*"/g, "")
    expect(shape(alarm)).toBe(shape(state))
    expect(alarm).not.toContain("data-state")
  })
})

describe("what a page without types can pass", () => {
  it("reads an alarm of null as none, as JSON writes none", () => {
    const none = { alarm: null } as unknown as { alarm: PageAlarm }
    const { container } = render(<CountFigure {...none}>4</CountFigure>)
    expect(slot(container, "count-figure").getAttribute("data-tone")).toBe("neutral")
  })

  const refusal = /takes a situation or an alarm \{ tone: "danger" \| "warning", label \}/

  it.each([
    ["a green tone", { tone: "success", label: "On time" }],
    ["an info tone", { tone: "info", label: "Shipped" }],
    ["no words", { tone: "danger", label: " " }],
    ["no label", { tone: "warning" }],
  ])("refuses an alarm of %s on every surface, naming what it got", (_, alarm) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const loose = { alarm } as unknown as { alarm: PageAlarm }
    expect(() => render(<CountFigure {...loose}>1</CountFigure>)).toThrow(refusal)
    expect(() => render(<CountBadge count={1} label="1" {...loose} />)).toThrow(refusal)
    expect(() => render(<AlarmLabel {...loose} />)).toThrow(/^AlarmLabel takes an alarm \{/)
    expect(() => render(<AlarmLabel {...loose} />)).toThrow(JSON.stringify(alarm))
  })

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a word", "late"],
  ])(
    "refuses an AlarmLabel of %s in a RangeError naming it and what it got, no situation",
    (got, alarm) => {
      vi.spyOn(console, "error").mockImplementation(() => {})
      const loose = { alarm } as unknown as { alarm: PageAlarm }
      const refused = (() => {
        try {
          render(<AlarmLabel {...loose} />)
        } catch (error) {
          return error
        }
        return undefined
      })()
      expect(refused).toBeInstanceOf(RangeError)
      expect((refused as Error).message).toBe(
        `AlarmLabel takes an alarm { tone: "danger" | "warning", label } in the page's words, never ${got === "a word" ? '"late"' : got}.`,
      )
    },
  )

  it("refuses an alarm of a word on a figure and a badge, naming it", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const loose = { alarm: "late" } as unknown as { alarm: PageAlarm }
    expect(() => render(<CountFigure {...loose}>1</CountFigure>)).toThrow(
      new RangeError(
        `CountFigure takes a situation or an alarm { tone: "danger" | "warning", label } in the page's words, never {"alarm":"late"}.`,
      ),
    )
    expect(() => render(<CountBadge label="1" {...loose} />)).toThrow(/^CountBadge takes a/)
  })

  it("refuses a situation beside an alarm on a figure and a badge", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const both = { alarm: late("danger"), situation: "openIncident" } as unknown as {
      alarm: PageAlarm
    }
    expect(() => render(<CountFigure {...both}>1</CountFigure>)).toThrow(/^CountFigure takes/)
    expect(() => render(<CountBadge label="1" {...both} />)).toThrow(/"situation":"openIncident"/)
  })
})
