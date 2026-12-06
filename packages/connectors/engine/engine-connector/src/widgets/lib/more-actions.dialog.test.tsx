// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@miragon/pulse-ui"
import { MoreActions } from "./more-actions.js"

/**
 * #576 item 9: a modal dialog leaves the rest of the document inert (Radix sets `pointer-events:
 * none` on the body and traps the focus), so a menu portaled under the body took no click there.
 * Inside a dialog the menu goes into the dialog, and its Escape closes the menu, not the dialog.
 */

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderInDialog() {
  const onOpenChange = vi.fn()
  const onExplain = vi.fn()
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Job at charge</DialogTitle>
        <DialogDescription>Its failure and what to do about it.</DialogDescription>
        <MoreActions label="More actions for the job at charge">
          <button type="button" role="menuitem" tabIndex={-1} onClick={onExplain}>
            Explain error in chat
          </button>
        </MoreActions>
      </DialogContent>
    </Dialog>,
  )
  const trigger = screen.getByRole("button", { name: "More actions for the job at charge" })
  return { trigger, onOpenChange, onExplain }
}

/** Radix listens for an outside click a task after the dialog opened. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

describe("MoreActions inside a modal dialog (#576)", () => {
  it("opens inside the dialog: its entry takes the focus and the click, the dialog stays", async () => {
    const { trigger, onOpenChange, onExplain } = renderInDialog()
    await settle()
    fireEvent.click(trigger)
    const menu = screen.getByRole("menu", { name: "More actions for the job at charge" })
    expect(screen.getByRole("dialog").contains(menu)).toBe(true)
    const entry = screen.getByRole("menuitem", { name: "Explain error in chat" })
    expect(document.activeElement).toBe(entry)

    fireEvent.pointerDown(entry)
    fireEvent.click(entry)
    expect(onExplain).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("menu")).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("Escape closes the menu alone and returns the focus to its button", async () => {
    const { trigger, onOpenChange } = renderInDialog()
    await settle()
    fireEvent.click(trigger)
    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(onOpenChange).not.toHaveBeenCalled()
    // The next Escape is the dialog's again.
    fireEvent.keyDown(trigger, { key: "Escape" })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("places the menu in the dialog's own box: its transform makes it the menu's containing block", () => {
    const { trigger } = renderInDialog()
    // The dialog's top right corner at (100, 700), where `top: 0; right: 0` put the hidden menu.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const box =
        this === trigger ? { top: 200, bottom: 224, right: 650 } : { top: 100, right: 700 }
      return box as DOMRect
    })
    fireEvent.click(trigger)
    // Under the button, its right edge at the button's, both from the dialog's corner.
    const below = 224 + 4 - 100
    const right = window.innerWidth - 650 - (window.innerWidth - 700)
    expect(screen.getByRole("menu").style).toMatchObject({ top: `${below}px`, right: `${right}px` })
  })
})
