import { expect, test, type Locator, type Page } from "@playwright/test"
import { CHAIN_ENGINE } from "../engines.js"
import { signIn } from "./web-sim.js"

/**
 * F52 (#696) on the canvas's count buttons, in the web app's process screen on the `chain`
 * deployment: "Dispatch order" draws the counts of its call activity as buttons that filter the
 * list (the chat's canvas draws its counts as a drawing, test-host's canvas-focus.spec.ts holds
 * its tab stop). A focused count shows the kit's ring as every kit control does: `--focus` at
 * `--focus-width`, so 3 px in high contrast (`data-cd-kontrast="hoch"`), and the system's
 * Highlight under forced colours, where the canvas paints in the system's palette itself. Its ring
 * shows whole (no ancestor clips it) and holds 3:1 on the paper in light and dark (WCAG 2.4.7,
 * 1.4.11).
 */

type Srgb = [number, number, number]

const DISPATCH = `/app/engines/${CHAIN_ENGINE}/processes/pulse-dispatch`

/** A count button of the call activity, focused by the keyboard, as a reader reaches it. */
async function focusCount(page: Page): Promise<Locator> {
  await signIn(page, DISPATCH, { deployment: "chain" })
  const count = page.locator("[data-badge-for=Activity_PrintShippingLabel] [data-part=badge-count]")
  await expect(count.first()).toBeVisible({ timeout: 15_000 })
  // Back from the second count to the first: the keyboard's focus, which shows its ring.
  await count.nth(1).focus()
  await page.keyboard.press("Shift+Tab")
  await expect(count.first()).toBeFocused()
  return count.first()
}

interface Ring {
  visible: boolean
  style: string
  width: number
  colour: Srgb
  paper: Srgb
  highlight: Srgb
  /** The ancestors whose clip cuts into the ring's box: none, or it does not show whole. */
  clippedBy: string[]
}

/** The focused count's ring as the browser lays it out and paints it. */
async function ringOf(count: Locator): Promise<Ring> {
  return await count.evaluate((button) => {
    const pen = document.createElement("canvas").getContext("2d")!
    const bytes = (value: string): [number, number, number] => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = value
      pen.fillRect(0, 0, 1, 1)
      const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
      return [r, g, b]
    }
    // A system colour as the forced palette resolves it.
    const probe = document.createElement("i")
    probe.style.forcedColorAdjust = "none"
    probe.style.color = "Highlight"
    document.body.append(probe)
    const highlight = bytes(getComputedStyle(probe).color)
    probe.remove()
    const style = getComputedStyle(button)
    const width = parseFloat(style.outlineWidth)
    const reach = parseFloat(style.outlineOffset) + width
    const own = button.getBoundingClientRect()
    const clippedBy: string[] = []
    for (let el = button.parentElement; el; el = el.parentElement) {
      const s = getComputedStyle(el)
      if (s.overflowX === "visible" && s.overflowY === "visible") continue
      const box = el.getBoundingClientRect()
      const cuts =
        own.left - reach < box.left + parseFloat(s.borderLeftWidth) - 0.5 ||
        own.top - reach < box.top + parseFloat(s.borderTopWidth) - 0.5 ||
        own.right + reach > box.right - parseFloat(s.borderRightWidth) + 0.5 ||
        own.bottom + reach > box.bottom - parseFloat(s.borderBottomWidth) + 0.5
      if (cuts) clippedBy.push(`${el.tagName.toLowerCase()}.${String(el.className)}`)
    }
    const paper = button.closest("[data-slot='bpmn-canvas']")!
    return {
      visible: button.matches(":focus-visible"),
      style: style.outlineStyle,
      width,
      colour: bytes(style.outlineColor),
      paper: bytes(getComputedStyle(paper).backgroundColor),
      highlight,
      clippedBy,
    }
  })
}

function relativeLuminance([r, g, b]: Srgb): number {
  const linear = (c: number) => {
    const x = c / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function contrast(a: Srgb, b: Srgb): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`a ${colorScheme} system`, () => {
    test.use({ colorScheme })

    test("a focused count shows the kit's ring, whole, 3:1 on its paper", async ({ page }) => {
      const ring = await ringOf(await focusCount(page))
      expect(ring.visible).toBe(true)
      expect(ring.style).toBe("solid")
      expect(ring.width).toBe(2)
      expect(ring.clippedBy, "an ancestor cuts the ring").toEqual([])
      expect(contrast(ring.colour, ring.paper)).toBeGreaterThanOrEqual(3)
    })
  })
}

test("high contrast (data-cd-kontrast): a focused count's ring is 3 px, as every kit ring", async ({
  page,
}) => {
  const count = await focusCount(page)
  await page.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
  const ring = await ringOf(count)
  expect(ring.visible).toBe(true)
  expect(ring.width).toBe(3)
  expect(ring.clippedBy).toEqual([])
})

test("forced colours: a focused count's ring is the system's Highlight", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" })
  const ring = await ringOf(await focusCount(page))
  expect(ring.visible).toBe(true)
  expect(ring.style).toBe("solid")
  expect(ring.colour).toEqual(ring.highlight)
})
