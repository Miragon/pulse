/// <reference types="node" />
import type { Page } from "playwright"

/**
 * How a suite screenshots a page in forced colours. Chromium 159 (Playwright 1.65) drops the
 * emulated forced colours' palette when it captures past the viewport (a full-page screenshot of a
 * page its viewport does not hold, or an element's larger than the viewport): that capture and
 * every later one paint the system colours in their usual values, and they compute so (GrayText
 * grey, not the forced palette's), while `(forced-colors: active)` still matches, so what a suite
 * read before no longer matches the pixels. Resizing the viewport and scrolling keep the palette,
 * so such a suite grows the viewport to the page's height when the page opens, or before it keeps
 * a full-page screenshot ({@link fitViewportToPage}), and screenshots the viewport, across the
 * page where it is wider ({@link viewportShots}).
 */

/** Grows the page's viewport to the document's height, its width kept, so its layout stays. */
export async function fitViewportToPage(page: Page): Promise<void> {
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error("a page without a viewport")
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  if (height > viewport.height) await page.setViewportSize({ width: viewport.width, height })
}

/**
 * A screenshot of the viewport at each horizontal scroll a page wider than its viewport needs, from
 * its left edge: the page px each starts at and its PNG. The page ends scrolled to its left edge.
 */
export async function viewportShots(page: Page): Promise<{ left: number; png: Buffer }[]> {
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error("a page without a viewport")
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  const shots: { left: number; png: Buffer }[] = []
  for (let next = 0; shots.length === 0 || next < width; next += viewport.width) {
    await page.evaluate((x) => window.scrollTo(x, 0), next)
    const left = await page.evaluate(() => window.scrollX)
    shots.push({ left, png: await page.screenshot() })
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  return shots
}
