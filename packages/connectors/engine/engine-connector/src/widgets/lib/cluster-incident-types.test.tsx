// @vitest-environment happy-dom
import { useIncidentTypeWords } from "@miragon/pulse-blocks"
import { IncidentTypes } from "@miragon/pulse-c8-core"
import { LocaleProvider } from "@miragon/pulse-ui"
import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"

// The screens the engine module builds name an incident's type by its engine's code, and the blocks
// that render them word it (`useIncidentTypeWords`, the instance's cards and the incidents by
// cause): in English the code made readable, in German by the blocks' table of the types the
// engines raise. That table is held here, where the engine module meets both: every type a Camunda
// 8 cluster raises (c8-core's IncidentTypes.WORDS) and Camunda 7's own two.

const CAMUNDA_7 = ["failedJob", "failedExternalTask"]

/** The words of each of `types` in `locale`, as the blocks say them. */
function wordsIn(locale: "en" | "de", types: readonly string[]): string[] {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LocaleProvider locale={locale}>{children}</LocaleProvider>
  )
  const { result } = renderHook(() => useIncidentTypeWords(), { wrapper })
  return types.map((type) => result.current(type))
}

describe("the incident types the engines raise, in the blocks' German", () => {
  it("has German words for each, never the English words of its code", () => {
    const types = [...CAMUNDA_7, ...IncidentTypes.WORDS]
    const english = wordsIn("en", types)
    const german = wordsIn("de", types)

    expect(types.filter((_, at) => german[at] === english[at])).toEqual([])
  })

  it("words a type no engine raises itself in the engine's own words", () => {
    expect(wordsIn("de", ["paymentDeclined"])).toEqual(["Payment declined"])
  })
})
