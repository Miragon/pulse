/**
 * How far two colours are apart as a reader sees them: OKLab (Björn Ottosson, 2020) for normal
 * vision and under the three colour-vision deficiencies at full severity (Machado, Oliveira and
 * Fernandes 2009), the maths `chart-ramp.test.ts` measures the series with, for the heat grid's
 * bands (`heat-ramp.test.ts`). Colours come in 8-bit channels, as theme-css.test-support's
 * `colour` resolves them.
 */

interface Rgb {
  r: number
  g: number
  b: number
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gamma = (c: number) => {
  const x = Math.min(1, Math.max(0, c))
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
}

/** OKLab of an sRGB colour in 0 to 1 channels. */
function oklab({ r, g, b }: Rgb): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map(linear) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const CVD = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const

export type Vision = "normal" | keyof typeof CVD
export const VISIONS: readonly Vision[] = ["normal", "protan", "deutan", "tritan"]

/** A colour of 8-bit channels as a reader of `vision` sees it, in OKLab. */
function seen({ r, g, b }: Rgb, vision: Vision): [number, number, number] {
  const unit = { r: r / 255, g: g / 255, b: b / 255 }
  if (vision === "normal") return oklab(unit)
  const lin = [unit.r, unit.g, unit.b].map(linear)
  const [x = 0, y = 0, z = 0] = CVD[vision].map((row) =>
    row.reduce((sum, k, i) => sum + k * (lin[i] ?? 0), 0),
  )
  return oklab({ r: gamma(x), g: gamma(y), b: gamma(z) })
}

/** OKLab distance ×100, the unit colour-vision checks are stated in. */
export function distance(a: Rgb, b: Rgb, vision: Vision): number {
  const [x, y] = [seen(a, vision), seen(b, vision)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100
}

/** OKLab lightness ×100, as a reader of `vision` sees the colour. */
export function lightness(c: Rgb, vision: Vision): number {
  return seen(c, vision)[0] * 100
}
