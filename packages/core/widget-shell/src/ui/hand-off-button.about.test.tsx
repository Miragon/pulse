// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { askAiPrompt } from "./ask-ai-prompt.js"
import { HandOffButton } from "./hand-off-button.js"
import { TestViewHost } from "./test-view-host.js"

// F112 (#696): the same hand-off at the end of every row had the same name in every row. `about`
// names the row after the action's own words, so a screen reader tells the rows' buttons apart.

afterEach(cleanup)

const prompt = askAiPrompt({ intent: "Explain this.", locale: "en", ids: { incidentId: "i1" } })

function renderIn(locale: string, about?: string, variant: "icon" | "subtle" = "icon") {
  render(
    <TestViewHost>
      <LocaleProvider locale={locale}>
        <HandOffButton action="findCause" variant={variant} about={about} prompt={prompt} />
      </LocaleProvider>
    </TestViewHost>,
  )
}

describe("HandOffButton's about: a row's hand-off names its row", () => {
  it("an icon's name and tooltip say the action's words, then the row", () => {
    renderIn("en", "Instance ORD-1")
    const button = screen.getByRole("button", { name: "Find cause in chat (Instance ORD-1)" })
    expect(button.getAttribute("title")).toBe("Find cause in chat (Instance ORD-1)")
  })

  it("in German too", () => {
    renderIn("de", "Instanz ORD-1")
    expect(
      screen.getByRole("button", { name: /^Ursache im Chat .+ \(Instanz ORD-1\)$/ }),
    ).toBeTruthy()
  })

  it("a labelled button keeps its words on screen, the row in its tooltip", () => {
    renderIn("en", "Instance ORD-1", "subtle")
    const button = screen.getByRole("button", { name: "Find cause in chat" })
    expect(button.getAttribute("title")).toBe("Find cause in chat (Instance ORD-1)")
  })

  it("without one it stays as it was", () => {
    renderIn("en")
    expect(screen.getByRole("button", { name: "Find cause in chat" })).toBeTruthy()
  })
})
