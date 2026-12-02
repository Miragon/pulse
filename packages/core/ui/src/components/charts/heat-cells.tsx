import { useId } from "react"
import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import type { ChartUnit } from "../../format/chart-types.js"
import { BoundMark } from "./bound-arrows.js"
import { cellArrow } from "./bound-marks.js"
import { PLOT } from "./chart-series.js"
import { bandText, type HeatBand, type HeatRamp, type RampStep } from "./heat-bands.js"
import { cutLabel, type CellBox } from "./heat-layout.js"

/**
 * The cells of a `HeatGrid`, which a `HeatCalendar` takes too: a cell per value in its band's step
 * of the grid's ramp, an unknown one hatched, the active one ringed, the row labels, and the
 * legend that names each band. The fills are the ramp's role variables as SVG attributes, the
 * edges and the forced colours the plot's classes, so the cells add no class to a stylesheet that
 * scans the kit.
 */

/** A band's fill: its step of the blue ramp (`--chart-3`) or the red bands (`--chart-danger-3`). */
const heatFill = (ramp: HeatRamp, step: RampStep): string =>
  `var(--chart${ramp === "red" ? "-danger" : ""}-${String(step)})`

/**
 * A cell's edge: a hairline in the border role inside its box, which marks a cell of the lightest
 * band off the surface and which high contrast turns to its strong edge (`data-cd-kontrast`).
 * Under forced colours, where the browser leaves the drawing's colours alone, the cell is the
 * system's canvas inside a CanvasText edge, and its {@link markShare} says its band.
 */
const CELL = "stroke-border stroke-1 forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]"
/** A dense cell ({@link isDense}): no edge of its own, the system's canvas under forced colours. */
const DENSE_CELL = "forced-colors:fill-[Canvas]"
/** The band's mark: painted in CanvasText under forced colours only, nothing elsewhere. */
const MARK = "forced-colors:fill-[CanvasText]"
/**
 * An unknown cell's edge, and the frame around a row of dense cells: the border role's hairline,
 * CanvasText under forced colours.
 */
const EDGE = "stroke-border stroke-1 forced-colors:stroke-[CanvasText]"
/** An unknown cell's hatch: hairlines in the muted foreground, CanvasText under forced colours. */
const HATCH = "stroke-muted-foreground stroke-1 forced-colors:stroke-[CanvasText]"
/** The active cell's ring: 2 px of the muted foreground, Highlight under forced colours. */
const RING = "stroke-muted-foreground stroke-2 forced-colors:stroke-[Highlight]"

/**
 * How much of a cell the band's mark fills from its foot under forced colours: none in the lowest
 * band's step (5), a quarter more each step up, the whole cell in the highest (1), so the bands
 * read apart where no colour is left.
 */
const markShare = (step: RampStep): number => (5 - step) / 4

/** A hatch's id for one drawing: React's id with only the characters an SVG reference keeps. */
export function useHatchId(): string {
  return `heat-hatch-${useId().replace(/[^\w-]/g, "")}`
}

/** The hatch an unknown cell takes: diagonal hairlines 4 px apart on the surface. */
export function HatchPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern
        id={id}
        width={4}
        height={4}
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line x1={2} x2={2} y1={0} y2={4} className={HATCH} />
      </pattern>
    </defs>
  )
}

/** The corner a cell rounds: 2 px where it has the room, square in a small one. */
const radiusOf = (box: CellBox): number => (box.width >= 10 && box.height >= 10 ? 2 : 0)

/** Below this width a cell's edge, a hairline on either side inside it, would cover its band. */
const DENSE_BELOW = 4

/**
 * A cell too narrow for an edge of its own (a year of days in a phone's width, under a pixel
 * each): it fills its whole box, edge to edge with its neighbours, so a row of them stays a strip
 * of its bands, never an empty plot, and one frame around the row ({@link RowFrame}) marks it off
 * the surface.
 */
export const isDense = (box: CellBox): boolean => box.width < DENSE_BELOW

/** A cell's drawn rect: inside its box by half the edge, or the whole box where it is dense. */
function innerOf(box: CellBox) {
  if (isDense(box)) return { ...box, rx: 0 }
  return {
    x: box.x + 0.5,
    y: box.y + 0.5,
    width: Math.max(0, box.width - 1),
    height: Math.max(0, box.height - 1),
    rx: radiusOf(box),
  }
}

/**
 * One cell: in its band's step, its edge a hairline inside its box, or hatched where its value is
 * unknown (`step` `null`), never the lightest band, which is a value. A lower bound (`atLeast`)
 * takes an arrow up in its middle, on its ground, where the cell has the room (`cellArrow`), cut
 * out of the band's mark under forced colours where the mark covers its head.
 */
export function HeatCell({
  box,
  ramp,
  step,
  hatch,
  atLeast = false,
}: {
  box: CellBox
  ramp: HeatRamp
  step: RampStep | null
  hatch: string
  atLeast?: boolean
}) {
  const inner = innerOf(box)
  const dense = isDense(box)
  if (step === null) {
    return (
      <rect
        data-slot="heat-cell"
        data-band="unknown"
        {...inner}
        fill={`url(#${hatch})`}
        className={dense ? undefined : EDGE}
      />
    )
  }
  const mark = inner.height * markShare(step)
  const arrow = atLeast ? cellArrow(inner, mark) : null
  return (
    <g data-slot="heat-cell" data-band={step}>
      <rect {...inner} fill={heatFill(ramp, step)} className={dense ? DENSE_CELL : CELL} />
      {mark > 0 && (
        <rect
          data-slot="heat-mark"
          x={inner.x}
          y={inner.y + inner.height - mark}
          width={inner.width}
          height={mark}
          fill="none"
          className={MARK}
        />
      )}
      {arrow && <BoundMark arrow={arrow} />}
    </g>
  )
}

/**
 * The frame around a row of dense cells, from its `first` cell's box to its `last`: the hairline
 * each cell draws where it has the room, so the lightest band stands off the surface here too.
 */
export function RowFrame({ first, last }: { first: CellBox; last: CellBox }) {
  return (
    <rect
      data-slot="heat-row-frame"
      x={first.x + 0.5}
      y={first.y + 0.5}
      width={Math.max(0, last.x + last.width - first.x - 1)}
      height={Math.max(0, first.height - 1)}
      fill="none"
      className={EDGE}
    />
  )
}

/**
 * The row labels in a gutter `room` px wide, at its right edge, each cut short to it and centred
 * on its row, the rows from `top` in steps of `rowStep`: a grid's rows, a calendar's weekdays.
 */
export function RowAxis({
  rows,
  room,
  top,
  rowStep,
  labelPx,
}: {
  rows: readonly { key: string; label: string }[]
  room: number
  top: number
  rowStep: number
  labelPx: number
}) {
  return (
    <g data-slot="heat-row-axis">
      {rows.map((row, r) => (
        <text
          key={row.key}
          x={room}
          y={top + (r + 0.5) * rowStep}
          dy="0.32em"
          textAnchor="end"
          className={PLOT.label}
        >
          {cutLabel(row.label, room, labelPx)}
        </text>
      ))}
    </g>
  )
}

/** The ring around the hovered or focused cell, in the gap around it. */
export function ActiveRing({ box }: { box: CellBox }) {
  return (
    <rect
      data-slot="heat-active"
      x={box.x - 1}
      y={box.y - 1}
      width={box.width + 2}
      height={box.height + 2}
      rx={radiusOf(box) + 1}
      fill="none"
      className={RING}
    />
  )
}

/** A band's key in the legend and the tooltip: one cell, small, as the grid draws it. */
export function HeatSwatch({ ramp, step }: { ramp: HeatRamp; step: RampStep | null }) {
  const hatch = useHatchId()
  return (
    <svg
      aria-hidden="true"
      width={12}
      height={12}
      viewBox="0 0 12 12"
      className="shrink-0 forced-colors:forced-color-adjust-none"
    >
      {step === null && <HatchPattern id={hatch} />}
      <HeatCell box={{ x: 0, y: 0, width: 12, height: 12 }} ramp={ramp} step={step} hatch={hatch} />
    </svg>
  )
}

/**
 * The legend above the grid: each band from the lowest to the highest with its bounds in the
 * grid's unit (`0–4`, `≥ 10` where the grid holds a lower bound), and the hatch where a cell is
 * unknown. Hidden from a screen reader, which reads every value in the table.
 */
export function HeatLegend({
  bands,
  ramp,
  unit,
  digits,
  unknown,
}: {
  bands: readonly HeatBand[]
  ramp: HeatRamp
  unit: ChartUnit
  /** The fraction digits the grid's percentages take (`heatDigits`). */
  digits: number
  unknown: boolean
}) {
  const words = useUiMessages()
  const at = { locale: useUiLocale(), digits }
  if (bands.length === 0 && !unknown) return null
  return (
    <ul
      aria-hidden="true"
      data-slot="chart-legend"
      className="text-small text-muted-foreground m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0"
    >
      {bands.map((band) => (
        <li
          key={band.step}
          data-band={band.step}
          className="inline-flex min-w-0 items-center gap-1.5"
        >
          <HeatSwatch ramp={ramp} step={band.step} />
          <span className="min-w-0 break-words tabular-nums">
            {bandText(band, unit, words, at)}
          </span>
        </li>
      ))}
      {unknown && (
        <li data-band="unknown" className="inline-flex min-w-0 items-center gap-1.5">
          <HeatSwatch ramp={ramp} step={null} />
          <span className="min-w-0 break-words">{words.chart.unknown}</span>
        </li>
      )}
    </ul>
  )
}
