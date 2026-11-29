import { expect, test, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { HEALTHY_ENGINE } from "./engines.js"

/**
 * F52 (#696) in the BUILT bundle, behind the minimal SEP-1865 host (see test-host/README.md): the
 * BPMN canvas, a tab stop (bpmn-js makes its SVG focusable), shows its focus. bpmn-js's container
 * clips whatever lies outside it, so the kit's ring 2 px outside every focused element was cut
 * whole there; the canvas draws it inside its edge. Measured where the layout decides: the ring's
 * box against every ancestor that clips, its colour on the paper in light and dark (WCAG 2.4.7,
 * 1.4.11), 3 px in high contrast, Highlight under forced colours. Screenshots of the focused canvas
 * in light and dark are attached to the run.
 */

type Srgb = [number, number, number]

const INSTANCE = {
  engine: HEALTHY_ENGINE,
  view: "instance-detail",
  processInstanceId: "pi-invoice-42",
}

async function openInstance(page: Page, theme: "light" | "dark"): Promise<FrameLocator> {
  const base = process.env.HOST_SIM_URL
  if (!base) throw new Error("HOST_SIM_URL is unset. Run via `playwright test -c test-host`")
  const query = new URLSearchParams({
    tool: "engine_open_cockpit",
    args: JSON.stringify(INSTANCE),
    theme,
  })
  await page.goto(`${base}/?${query.toString()}`)
  return page.frameLocator("#app")
}

/**
 * The canvas, drawn, focused the way a keyboard reaches it: back from the zoom bar beside it, past
 * bpmn.io's link between the two.
 */
async function focusCanvas(page: Page, app: FrameLocator): Promise<Locator> {
  const canvas = app.getByRole("img", { name: "BPMN process diagram" })
  await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
  await app.getByRole("button", { name: "Zoom in" }).focus()
  const focused = () => canvas.evaluate((svg) => document.activeElement === svg)
  for (let step = 0; step < 3 && !(await focused()); step++) {
    await page.keyboard.press("Shift+Tab")
  }
  await expect(canvas).toBeFocused()
  return canvas
}

interface Ring {
  visible: boolean
  style: string
  width: number
  offset: number
  colour: Srgb
  paper: Srgb
  /** The ancestors whose clip cuts into the ring's box: none, or it does not show. */
  clippedBy: string[]
}

/** The focused canvas's ring as the browser lays it out and paints it. */
async function ringOf(canvas: Locator): Promise<Ring> {
  return await canvas.evaluate((svg) => {
    const pen = document.createElement("canvas").getContext("2d")!
    const bytes = (value: string): [number, number, number] => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = value
      pen.fillRect(0, 0, 1, 1)
      const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
      return [r, g, b]
    }
    const style = getComputedStyle(svg)
    const width = parseFloat(style.outlineWidth)
    const offset = parseFloat(style.outlineOffset)
    const own = svg.getBoundingClientRect()
    // The ring runs from `offset` to `offset + width` outside the SVG's border box.
    const reach = offset + width
    const ring = {
      left: own.left - reach,
      top: own.top - reach,
      right: own.right + reach,
      bottom: own.bottom + reach,
    }
    const clippedBy: string[] = []
    for (let el = svg.parentElement; el; el = el.parentElement) {
      const s = getComputedStyle(el)
      if (s.overflowX === "visible" && s.overflowY === "visible") continue
      const box = el.getBoundingClientRect()
      const clip = {
        left: box.left + parseFloat(s.borderLeftWidth),
        top: box.top + parseFloat(s.borderTopWidth),
        right: box.right - parseFloat(s.borderRightWidth),
        bottom: box.bottom - parseFloat(s.borderBottomWidth),
      }
      const cuts =
        ring.left < clip.left - 0.5 ||
        ring.top < clip.top - 0.5 ||
        ring.right > clip.right + 0.5 ||
        ring.bottom > clip.bottom + 0.5
      if (cuts) clippedBy.push(`${el.tagName.toLowerCase()}.${el.className}`)
    }
    const paper = svg.closest("[data-slot='bpmn-canvas']")!
    return {
      visible: svg.matches(":focus-visible"),
      style: style.outlineStyle,
      width,
      offset,
      colour: bytes(style.outlineColor),
      paper: bytes(getComputedStyle(paper).backgroundColor),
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

for (const theme of ["light", "dark"] as const) {
  test(`${theme} host: the focused canvas shows the kit's ring inside its edge, uncut, 3:1 on its paper`, async ({
    page,
  }, testInfo) => {
    const app = await openInstance(page, theme)
    const canvas = await focusCanvas(page, app)
    const ring = await ringOf(canvas)
    expect(ring.visible).toBe(true)
    expect(ring.style).toBe("solid")
    expect(ring.width).toBe(2)
    expect(ring.clippedBy, "an ancestor cuts the ring").toEqual([])
    expect(contrast(ring.colour, ring.paper)).toBeGreaterThanOrEqual(3)
    const diagram = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-diagram'][1]")
    const path = testInfo.outputPath(`canvas-focus-${theme}.png`)
    await diagram.screenshot({ path })
    await testInfo.attach(`canvas-focus-${theme}`, { path, contentType: "image/png" })
  })
}

test("high contrast (data-cd-kontrast): the canvas's ring is 3 px, still inside its edge", async ({
  page,
}) => {
  const app = await openInstance(page, "dark")
  const canvas = await focusCanvas(page, app)
  await app.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
  const ring = await ringOf(canvas)
  expect(ring.visible).toBe(true)
  expect(ring.width).toBe(3)
  expect(ring.offset).toBe(-3)
  expect(ring.clippedBy).toEqual([])
  expect(contrast(ring.colour, ring.paper)).toBeGreaterThanOrEqual(3)
})

test("forced colours: the canvas's ring is the system's Highlight on its Canvas paper", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" })
  const app = await openInstance(page, "light")
  const canvas = await focusCanvas(page, app)
  const ring = await ringOf(canvas)
  const highlight = await canvas.evaluate((svg) => {
    const probe = document.createElement("i")
    probe.style.forcedColorAdjust = "none"
    probe.style.color = "Highlight"
    svg.parentElement!.append(probe)
    const pen = document.createElement("canvas").getContext("2d")!
    pen.fillStyle = getComputedStyle(probe).color
    probe.remove()
    pen.fillRect(0, 0, 1, 1)
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
    return [r, g, b] as Srgb
  })
  expect(ring.style).toBe("solid")
  expect(ring.colour).toEqual(highlight)
  expect(ring.clippedBy).toEqual([])
})
