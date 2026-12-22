// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { failureLine } from "./action-feedback.js"
import { ConfirmDialog } from "./confirm-dialog.js"
import { describeError } from "./describe-error.js"

afterEach(cleanup)

/**
 * #576 item 8: a write whose answer never came may have gone through, and every place that words
 * its failure says so alike: the toast (`failureLine`), the write's dialog (`ConfirmDialog`) and
 * the line at its control (`describeError`, which `WriteError` renders). None says to try again
 * at once, which could apply the write twice.
 */

const TIMED_OUT =
  "engine prod did not respond within 30000 ms (timeout) — the PUT may still have been applied; check the current state before retrying, and again later while it looks unchanged: the engine may still be working on it"
const CUT_OFF =
  "connection to engine prod failed (UND_ERR_SOCKET) — the POST may still have been applied; check the current state before retrying, and again later while it looks unchanged: the engine may still be working on it"

const MAY_HAVE_APPLIED = {
  en: "It may have worked anyway. Check the current state before you try again.",
  de: "Vielleicht hat es trotzdem geklappt. Prüf den aktuellen Stand, bevor du es noch mal versuchst.",
} as const

describe("a write that may have been applied (#576)", () => {
  it.each(["en", "de"] as const)("%s: describeError's hint is the toast's words", (locale) => {
    for (const text of [TIMED_OUT, CUT_OFF]) {
      const described = describeError(new Error(text), locale)
      expect(described.hint).toBe(MAY_HAVE_APPLIED[locale])
      expect(failureLine(new Error(text), locale)).toBe(
        `${described.title}. ${MAY_HAVE_APPLIED[locale]}`,
      )
    }
  })

  it("keeps what happened in the title and the engine's text under Details", () => {
    expect(describeError(new Error(TIMED_OUT), "en")).toMatchObject({
      kind: "timeout",
      title: "Engine prod did not respond in time",
      details: TIMED_OUT,
    })
  })

  // A read's timeout carries no caveat: retrying it changes nothing on the engine.
  it("leaves a read's timeout its own hint", () => {
    expect(
      describeError(new Error("engine prod did not respond within 30000 ms (timeout)"), "en").hint,
    ).toBe("Try again in a moment. If it keeps happening, the engine may be under heavy load.")
  })

  it("the write's dialog says it as the toast does, never to try again in a moment", () => {
    render(
      <LocaleProvider locale="en">
        <ConfirmDialog
          open
          onOpenChange={vi.fn()}
          title="Retry this job?"
          description="The engine runs it again."
          target={[["Job", "job-1"]]}
          confirmLabel="Retry job"
          keepLabel="Keep job"
          error={new Error(TIMED_OUT)}
          onConfirm={vi.fn()}
        />
      </LocaleProvider>,
    )
    const dialog = screen.getByRole("alertdialog", { name: "Retry this job?" })
    expect(dialog.textContent).toContain("Engine prod did not respond in time")
    expect(dialog.textContent).toContain(MAY_HAVE_APPLIED.en)
    expect(dialog.textContent).not.toContain("Try again in a moment")
  })
})
