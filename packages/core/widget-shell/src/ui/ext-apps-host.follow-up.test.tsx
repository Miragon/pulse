// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { AskAiButton } from "./ask-ai-button.js"
import { askAiPrompt } from "./ask-ai-prompt.js"
import { ExtAppsViewHost } from "./ext-apps-host.js"
import { fakeRuntime } from "./ext-apps-host.test-support.js"
import { SLOW_HINT_MS, ViewFrame } from "./view-frame.js"

/**
 * #576 item 2: a hand-off posts into the chat only where the host takes a message (MCP Apps'
 * `message` capability). On a chat host without it the hand-off offers its prompt to copy instead
 * of a button that sends nothing, and the frame's words stay a chat's: the view sits in one.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const prompt = askAiPrompt({ intent: "Explain this.", locale: "en", ids: { incidentId: "i1" } })

function renderHandOff(messages: boolean) {
  const runtime = fakeRuntime({ messages, hostContext: { locale: "en-US" } })
  render(
    <ExtAppsViewHost runtime={runtime}>
      <AskAiButton prompt={prompt} label="Find cause in chat" />
    </ExtAppsViewHost>,
  )
  return runtime
}

describe("a hand-off on a chat host (#576)", () => {
  it("posts into the chat where the host takes a message", () => {
    const runtime = renderHandOff(true)
    fireEvent.click(screen.getByRole("button", { name: "Find cause in chat" }))
    expect(runtime.sendFollowUp).toHaveBeenCalledWith(prompt)
  })

  it("offers its prompt to copy where the host takes none, and sends nothing", async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    const runtime = renderHandOff(false)
    expect(screen.queryByRole("button", { name: "Find cause in chat" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Copy prompt: Find cause in chat" }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(prompt))
    expect(runtime.sendFollowUp).not.toHaveBeenCalled()
  })

  it("keeps the frame's chat words on a host that takes no message", async () => {
    vi.useFakeTimers()
    render(
      <ExtAppsViewHost runtime={fakeRuntime({ messages: false })}>
        <ViewFrame call={{ phase: { phase: "waiting" }, retry: () => {} }} view={() => null} />
      </ExtAppsViewHost>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SLOW_HINT_MS)
    })
    expect(
      screen.getByText(
        "This is taking longer than usual. If nothing happens, ask in the chat again.",
      ),
    ).toBeTruthy()
  })
})
