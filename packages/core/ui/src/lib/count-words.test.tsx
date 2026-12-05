// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { formatCompactCount, formatCount, setFormatLocale } from "../format/index.js"
import { LocaleProvider, useUiLocale } from "../locale/locale-provider.js"
import { compactCountText, countText } from "./count-words.js"

/**
 * Counts on screen keep their formatters per locale (`numberFormat`) and the kit's locale its tag
 * (`tagOf`), never "the current" one: a page that switches its locale between two renders writes
 * the next render's counts in the new one, in the format locale and in the kit's alike. How many
 * formatters are kept: `src/format/kept-formats.test.ts`.
 */

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setFormatLocale(undefined)
})

/** A count in the format locale and in the kit's, exact and compact. */
function Counts({ count }: { count: number }) {
  const locale = useUiLocale()
  const texts = [
    formatCount(count),
    formatCompactCount(count),
    countText(count, locale),
    compactCountText(count, locale),
  ]
  return <p>{texts.join(" | ")}</p>
}

const page = (locale: string) => (
  <LocaleProvider locale={locale}>
    <Counts count={1_234_567} />
  </LocaleProvider>
)

describe("counts on screen", () => {
  it("are written in the locale a page switches to between two renders, and back", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    const { rerender } = render(page("en"))
    const english = "1,234,567 | 1.2M | 1,234,567 | 1.2M"
    expect(screen.getByRole("paragraph").textContent).toBe(english)
    setFormatLocale({ language: "de", locale: "de-DE" })
    rerender(page("de"))
    expect(screen.getByRole("paragraph").textContent).toBe(
      "1.234.567 | 1,2 Mio. | 1.234.567 | 1,2 Mio.",
    )
    setFormatLocale({ language: "en", locale: "en-US" })
    rerender(page("en"))
    expect(screen.getByRole("paragraph").textContent).toBe(english)
  })

  it("read the kit's locale as a tag once for all the counts a chart writes in it", () => {
    const canonical = vi.spyOn(Intl, "getCanonicalLocales")
    const texts = Array.from({ length: 365 }, (_, i) => countText(i * 1000, "de-DE"))
    expect([texts[2], texts[364]]).toEqual(["2.000", "364.000"])
    expect(canonical).toHaveBeenCalledTimes(1)
  })
})
