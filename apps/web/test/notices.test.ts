import { describe, expect, it, vi } from "vitest"
import { PageNotices } from "../src/notices.js"

/** The frame's notices withdrawn where they no longer hold: a call went on a renewed session. */

describe("PageNotices.withdraw", () => {
  it("withdraws an ended or a changed session's notice, telling its listeners once", () => {
    for (const notice of ["ended", "changed"] as const) {
      const notices = new PageNotices()
      const listener = vi.fn()
      notices.subscribe(listener)
      notices.show(notice)
      notices.withdraw("ended", "changed")
      notices.withdraw("ended", "changed")
      expect([notices.current(), listener.mock.calls.length]).toEqual([undefined, 2])
    }
  })

  it("leaves a notice it does not name, and nothing where none shows", () => {
    const notices = new PageNotices()
    const listener = vi.fn()
    notices.subscribe(listener)
    notices.withdraw("ended", "changed")
    notices.show("sign-out-failed")
    notices.withdraw("ended", "changed")
    expect([notices.current(), listener.mock.calls.length]).toEqual(["sign-out-failed", 1])
  })
})
