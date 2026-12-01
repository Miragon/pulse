/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { distance, lightness, VISIONS } from "./colour-vision.test-support.js"
import {
  colour,
  contrast,
  DARK,
  DARK_KONTRAST,
  KONTRAST,
  LIGHT,
  MODES,
  role,
  roleValue,
  type Mode,
} from "./theme-css.test-support.js"

/**
 * A heat grid's bands (owner decision K7 of #768, 2026-11-30): the blue ramp's five steps, and the
 * red bands of a grid of open incidents, five steps from `--danger` toward the card, the one
 * tinted surface red takes. A band is read beside its neighbours and the legend, never named alone
 * as a series is, and every cell's exact value stands in the table and on focus, so neighbours keep
 * 4 or more apart in OKLab lightness and distance, for normal vision and under protan, deutan and
 * tritan vision, in light and dark. That is half the series' distance bar of 8 and 40 % of their
 * lightness bar of 10 (`chart-ramp.test.ts`): the least the blue ramp's own steps keep as bands
 * (4.29 between `--chart-2` and `--chart-3` on dark under deutan vision, 4.20 from the lightest
 * band to the light card), taken as the floor rather than moving roles a page may already fill
 * with (`chart-ramp.test.ts` holds them as they are). The red bands, new with the heat grid, keep their neighbours 6 or more apart. The
 * band of the highest values is 3:1 on the card and the ground (a graphic a reader must make out,
 * WCAG 1.4.11), the band of the lowest 4 or more apart from the card in either ramp, so a low
 * value never reads as an empty cell. The role contrast pairs stay as they are.
 */

const STEPS = [1, 2, 3, 4, 5] as const
const RAMPS = {
  blue: STEPS.map((step) => `--chart-${String(step)}`),
  red: STEPS.map((step) => `--chart-danger-${String(step)}`),
}
const shade = (name: string, mode: Mode) => colour(roleValue(name, mode))
/** The least two neighbouring bands keep apart, by ramp (OKLab ×100). */
const BARS: Readonly<Record<string, number>> = { blue: 4, red: 6 }
/** The least the lowest band keeps apart from the card, in either ramp. */
const CARD_BAR = 4

describe("the red bands (theme.css)", () => {
  it("are the roles --danger toward --card in each mode: no hex, no --cd-* of their own", () => {
    // Mixed from the roles themselves, so a brand's --danger and a host's card carry over.
    const TO_CARD = /^color-mix\(in srgb, var\(--danger\) \d+%, var\(--card\)\)$/
    for (const decls of [LIGHT, DARK]) {
      const [first, ...rest] = RAMPS.red.map((name) => decls[name] ?? "")
      expect(first).toBe("var(--danger)")
      for (const value of rest) expect(value).toMatch(TO_CARD)
    }
    for (const mode of MODES) {
      expect(roleValue("--chart-danger-1", mode)).toBe(role("--danger", mode))
      expect(roleValue("--chart-danger-5", mode)).toContain(role("--card", mode))
    }
  })

  it("step from the band that stands off the card most, each next one nearer to it", () => {
    for (const mode of MODES) {
      const card = lightness(shade("--card", mode), "normal")
      const gaps = RAMPS.red.map((name) => Math.abs(lightness(shade(name, mode), "normal") - card))
      expect(
        [...gaps].sort((a, b) => b - a),
        mode,
      ).toEqual(gaps)
    }
  })
})

describe.each(Object.entries(RAMPS))("a heat grid's %s bands", (ramp, bands) => {
  const BAR = BARS[ramp] ?? 0
  it.each(MODES.flatMap((mode) => VISIONS.map((vision) => [mode, vision] as const)))(
    `keep their neighbours ${String(BAR)} or more apart in lightness and in OKLab (%s, %s vision)`,
    (mode, vision) => {
      const shades = bands.map((name) => shade(name, mode))
      for (const [i, band] of shades.slice(1).entries()) {
        const neighbour = shades[i] ?? band
        const pair = `${bands[i] ?? ""} and ${bands[i + 1] ?? ""}`
        expect(distance(neighbour, band, vision), pair).toBeGreaterThanOrEqual(BAR)
        const gap = Math.abs(lightness(neighbour, vision) - lightness(band, vision))
        expect(gap, pair).toBeGreaterThanOrEqual(BAR)
      }
      const lowest = shades.at(-1) ?? shades[0]
      if (lowest) {
        expect(
          distance(lowest, shade("--card", mode), vision),
          "lowest and card",
        ).toBeGreaterThanOrEqual(CARD_BAR)
      }
    },
  )

  it.each(MODES)("draw the highest values 3:1 on the card and the ground (%s)", (mode) => {
    const [strongest = ""] = bands
    for (const surface of ["--card", "--background"]) {
      expect(
        contrast(shade(strongest, mode), shade(surface, mode)),
        surface,
      ).toBeGreaterThanOrEqual(3)
    }
  })
})

describe("a heat grid's cells in high contrast (data-cd-kontrast)", () => {
  it("edge every cell in the strong border, 3:1 on the card, so the lightest band stands off it", () => {
    for (const [mode, decls] of [
      ["light", KONTRAST],
      ["dark", DARK_KONTRAST],
    ] as const) {
      const edge = colour(decls["--border"] ?? "")
      expect(contrast(edge, shade("--card", mode)), mode).toBeGreaterThanOrEqual(3)
    }
  })
})

describe("the red bands' use", () => {
  const SRC = fileURLToPath(new URL("..", import.meta.url))
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return sources(path)
      return /\.(tsx?|css)$/.test(entry.name) && !/\.test(-support)?\./.test(entry.name)
        ? [path]
        : []
    })

  it("is the heat grid's alone: never a series, a status surface or another part", () => {
    const users = sources(SRC)
      .filter((path) => /chart-danger/.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path))
      .sort()
    expect(users).toEqual([
      "components/charts/heat-bands.ts",
      "components/charts/heat-cells.tsx",
      "index.ts",
      "theme.css",
      "theme/role-tokens.ts",
    ])
  })
})
