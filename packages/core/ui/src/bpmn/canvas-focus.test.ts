import { describe, expect, it } from "vitest"
import {
  composite,
  contrastRatio,
  parseThemeVariables,
  resolveColor,
  themeStylesheets,
  type Rgba,
} from "../testing/index.js"
import { BPMN_CANVAS_ROLES, BPMN_CANVAS_VARS, BPMN_OVERLAY_CSS } from "./bpmn-tokens.js"

// F52 (#696): bpmn-js makes the canvas's SVG a tab stop, and its container clips what lies
// outside it, so the kit's ring 2 px outside every focused element never showed on a canvas. The
// canvas draws the ring inside its edge, from the kit's roles, in every mode. Where a real layout
// decides (the ring's box against its clipping ancestors, its colour on the paper), the built
// bundle's test:host measures it (`apps/mcp-server/test-host/canvas-focus.spec.ts`). A count on the
// canvas that is a button keeps the kit's ring outside its badge, from the same roles (the web app's
// process screen measures it, `apps/mcp-server/test-host/web/canvas-focus.spec.ts`).

type Mode = "light" | "dark"
const THEME = parseThemeVariables(...themeStylesheets())
const [, THEME_CSS] = themeStylesheets()
const FORCED = "@media (forced-colors: active)"
/** The tab stop: bpmn-js's SVG (`useBpmnViewer` names it the image) on the kit's canvas. */
const CANVAS_FOCUS = '[data-slot="bpmn-canvas"] .djs-container > svg:focus-visible'
/** A count on the canvas that leads somewhere: a button (`BpmnDiagram`, the blocks' cluster). */
const COUNT_FOCUS = ".badge-cluster__count:focus-visible"

/**
 * The declarations of the rule whose selector list holds `selector` in the overlay CSS, under
 * `media` (null: top level).
 */
function block(selector: string, media: string | null = null): string {
  const scope =
    media === null ? BPMN_OVERLAY_CSS.split(FORCED)[0] : BPMN_OVERLAY_CSS.split(media)[1]
  const rule = Array.from(scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(([, selectors]) =>
    selectors.split(",").some((each) => each.trim() === selector),
  )
  expect(rule, `${media ?? "top level"}: ${selector}`).toBeDefined()
  return rule![2].trim()
}

const OPAQUE_WHITE: Rgba = { r: 1, g: 1, b: 1, a: 1 }

/** A role as it paints on the canvas of `mode`: the theme, the canvas's variables over it. */
function onCanvas(value: string, mode: Mode): Rgba {
  const scope = new Map([...THEME[mode], ...Object.entries(BPMN_CANVAS_ROLES[mode])])
  const paper = composite(resolveColor(`var(${BPMN_CANVAS_VARS.paper})`, scope), OPAQUE_WHITE)
  return composite(resolveColor(value, scope), paper)
}

describe("the focused canvas shows the kit's ring inside its edge (F52, WCAG 2.4.7)", () => {
  it("draws the ring in --focus at --focus-width, as far inside the edge as it is wide", () => {
    const ring = block(CANVAS_FOCUS)
    expect(ring).toContain("outline: var(--focus-width) solid var(--focus);")
    // Inside: the container clips everything past the SVG's edge, so an outset ring is cut whole.
    expect(ring).toContain("outline-offset: calc(-1 * var(--focus-width));")
  })

  it("widens it to 3 px in high contrast through the kit's --focus-width", () => {
    expect(THEME_CSS).toMatch(/\[data-cd-kontrast="hoch"\][^{]*\{[^}]*--focus-width: 3px;/)
  })

  it("keeps it in the system's Highlight under forced colours, where the canvas paints its own", () => {
    expect(block(CANVAS_FOCUS, FORCED)).toBe("outline-color: Highlight;")
    expect(block('[data-slot="bpmn-canvas"]', FORCED)).toContain("forced-color-adjust: none;")
  })

  it.each(["light", "dark"] as const)(
    "holds 3:1 against the %s paper it lies on (1.4.11)",
    (mode) => {
      const ring = onCanvas("var(--focus)", mode)
      const paper = onCanvas(`var(${BPMN_CANVAS_VARS.paper})`, mode)
      expect(contrastRatio(ring, paper)).toBeGreaterThanOrEqual(3)
    },
  )
})

describe("a count button on the canvas takes the kit's ring", () => {
  it("in --focus at --focus-width, 3 px in high contrast as every kit ring", () => {
    expect(block(COUNT_FOCUS)).toContain("outline: var(--focus-width) solid var(--focus);")
  })

  it("in the system's Highlight under forced colours, where the canvas paints its own", () => {
    expect(block(`[data-slot="bpmn-canvas"] ${COUNT_FOCUS}`, FORCED)).toBe(
      "outline-color: Highlight;",
    )
  })
})
