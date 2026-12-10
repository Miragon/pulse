// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import type { CauseListData } from "@miragon/pulse-screens"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { namesCause, useCauseLists, useIncidentTypeWords } from "./cause-lists.js"
import { PROD_1, PROD_2 } from "./causes.test-support.js"

afterEach(cleanup)

/** A hook under pulse-ui's locale `locale`. */
function inLocale(locale: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <LocaleProvider locale={locale}>{children}</LocaleProvider>
  }
}

describe("useCauseLists", () => {
  it("merges the engines' lists as the format does, the engines that failed counted as unread", () => {
    const lists: readonly CauseListData[] = [PROD_1, PROD_2]
    const unread = ["prod-4"]
    const { result } = renderHook(() => useCauseLists(lists, unread))

    expect(result.current.totals.engines).toBe(2)
    expect(result.current.engines.map(({ engine, read }) => [engine, read !== null])).toEqual([
      ["prod-1", true],
      ["prod-2", true],
      ["prod-4", false],
    ])
  })

  it("keeps one merge while its lists and its engines stay the same", () => {
    const lists: readonly CauseListData[] = [PROD_1]
    const unread: readonly string[] = []
    const { result, rerender } = renderHook(() => useCauseLists(lists, unread))
    const first = result.current
    rerender()

    expect(result.current).toBe(first)
  })

  it("merges once while each render builds its arrays anew of the same answers, anew on another", () => {
    const { result, rerender } = renderHook(
      ({ lists }: { lists: readonly CauseListData[] }) => useCauseLists([...lists], ["prod-4"]),
      { initialProps: { lists: [PROD_1, PROD_2] } },
    )
    const first = result.current
    rerender({ lists: [PROD_1, PROD_2] })

    expect(result.current).toBe(first)
    rerender({ lists: [PROD_1] })
    expect(result.current).not.toBe(first)
    expect(result.current.totals.engines).toBe(1)
  })
})

describe("namesCause", () => {
  it("names a cause where the filter names its element, its type and its message alone", () => {
    expect(namesCause({ elementId: "charge", type: "failedJob", signature: "declined" })).toBe(true)
    expect(namesCause({ elementId: "charge", type: "failedJob" })).toBe(false)
    expect(namesCause({ bpmnProcessId: "order", signature: "declined" })).toBe(false)
    expect(namesCause({})).toBe(false)
  })
})

describe("useIncidentTypeWords", () => {
  it.each([
    ["en", "failedJob", "Failed job"],
    ["en", "JOB_NO_RETRIES", "Job no retries"],
    ["de", "failedJob", "Fehlgeschlagener Job"],
  ])("words a type in %s: %s as %s", (locale, type, words) => {
    const { result } = renderHook(() => useIncidentTypeWords(), { wrapper: inLocale(locale) })

    expect(result.current(type)).toBe(words)
  })
})
