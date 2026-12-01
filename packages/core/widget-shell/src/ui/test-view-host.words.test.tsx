// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import type { ReactNode } from "react"
import { cleanup, renderHook } from "@testing-library/react"
import { NEUTRAL_PAGE_HINTS, PAGE_HINTS } from "./page-hints.js"
import { TestViewHost, type TestViewHostProps } from "./test-view-host.js"
import { useErrorWords } from "./view-host.js"

/**
 * The test host brings a page's words of what to do after a failure as `mountApp` does, so a
 * widget test of a page reads the words the page shows: none in a chat, Pulse's where the page
 * has a start page they lead to, the neutral ones where it has none.
 */

afterEach(cleanup)

function wordsUnder(props: Omit<TestViewHostProps, "children">) {
  const { result } = renderHook(() => useErrorWords(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <TestViewHost {...props}>{children}</TestViewHost>
    ),
  })
  return result.current.pageHints
}

describe("TestViewHost: a page's words of a failure", () => {
  it("brings none in a chat, Pulse's with a start page, and the neutral ones without", () => {
    expect(wordsUnder({})).toBeUndefined()
    expect(wordsUnder({ followUp: "none", startPage: "/app" })).toBe(PAGE_HINTS)
    expect(wordsUnder({ followUp: "copy", startPage: "/app" })).toBe(PAGE_HINTS)
    expect(wordsUnder({ followUp: "none" })).toBe(NEUTRAL_PAGE_HINTS)
  })
})
