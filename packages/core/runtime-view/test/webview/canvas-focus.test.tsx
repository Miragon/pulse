import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { FIXTURES } from "../../dev/webview/fixtures/states.js"
import { mountApp, waitForElement, type Harness } from "./harness.js"

const MODES: readonly (readonly [theme: string, contrast: string | undefined, width: number])[] = [
  ["light", undefined, 2],
  ["dark", undefined, 2],
  ["dark", "hoch", 3],
]

function ancestorsClippingTheRingOf(svg: SVGSVGElement): string[] {
  const style = getComputedStyle(svg)
  const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
  const own = svg.getBoundingClientRect()
  const cut: string[] = []
  for (let el = svg.parentElement; el; el = el.parentElement) {
    const s = getComputedStyle(el)
    if (s.overflowX === "visible" && s.overflowY === "visible") continue
    const box = el.getBoundingClientRect()
    const outside =
      own.left - reach < box.left + parseFloat(s.borderLeftWidth) - 0.5 ||
      own.top - reach < box.top + parseFloat(s.borderTopWidth) - 0.5 ||
      own.right + reach > box.right - parseFloat(s.borderRightWidth) + 0.5 ||
      own.bottom + reach > box.bottom - parseFloat(s.borderBottomWidth) + 0.5
    if (outside) cut.push(el.className)
  }
  return cut
}

describe.each(MODES)(
  "F52: the canvas focused by keyboard (%s, contrast %s)",
  (theme, contrast, width) => {
    let harness: Harness | undefined
    afterEach(() => {
      harness?.unmount()
    })

    it("shows its whole ring inside its edge, where bpmn-js's container clips nothing of it", async () => {
      await page.viewport(1300, 900)
      harness = mountApp()
      document.documentElement.dataset.cdTheme = theme
      if (contrast !== undefined) document.documentElement.dataset.cdKontrast = contrast
      harness.publish(FIXTURES.definition)
      const canvas = await waitForElement<SVGSVGElement>(harness.root, ".djs-container > svg")
      canvas.focus()
      await userEvent.tab()
      await userEvent.tab({ shift: true })
      expect(document.activeElement).toBe(canvas)
      const style = getComputedStyle(canvas)
      expect(style.outlineStyle).toBe("solid")
      expect(parseFloat(style.outlineWidth)).toBe(width)
      expect(parseFloat(style.outlineOffset)).toBe(-width)
      expect(ancestorsClippingTheRingOf(canvas)).toEqual([])
    })
  },
)
