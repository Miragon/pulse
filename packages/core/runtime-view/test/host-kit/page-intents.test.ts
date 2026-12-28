import { describe, expect, test, vi } from "vitest"
import { PageIntents } from "../../src/host-kit/index.js"

describe("what a page posts to its host", () => {
  test("reaches the panel when it is an intent", () => {
    expect(PageIntents.admit({ type: "refresh" })).toEqual({ type: "refresh" })
  })

  test("is dropped when it is no intent", () => {
    const noteActivity = vi.fn()

    expect(PageIntents.admit({ type: "nonsense" }, noteActivity)).toBeUndefined()
    expect(PageIntents.admit("ready", noteActivity)).toBeUndefined()
    expect(noteActivity).not.toHaveBeenCalled()
  })

  test("counts as use, not as an intent, when it is activity", () => {
    const noteActivity = vi.fn()

    expect(PageIntents.admit({ type: "activity" }, noteActivity)).toBeUndefined()
    expect(PageIntents.admit({ type: "activity" })).toBeUndefined()
    expect(noteActivity).toHaveBeenCalledOnce()
  })
})
