import type { CSSProperties } from "react"
import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import { cn } from "../../lib/utils.js"
import { chartValueOf } from "../../format/index.js"
import type { ChartPoint, ChartUnit, HeatGridColumn } from "../../format/chart-types.js"
import { placeLabels } from "./chart-layout.js"
import { PlotSvg } from "./chart-frame.js"
import {
  ChartTable,
  PLOT_TARGET,
  POINT_AXIS,
  PointAxis,
  TOOLTIP,
  useChartWidth,
} from "./chart-parts.js"
import { PLOT } from "./chart-series.js"
import { valueTextAt } from "./chart-values.js"
import {
  bandOf,
  heatBands,
  heatDigits,
  heatRampOf,
  type HeatBand,
  type HeatRamp,
} from "./heat-bands.js"
import {
  ActiveRing,
  HatchPattern,
  HeatCell,
  HeatLegend,
  HeatSwatch,
  isDense,
  RowFrame,
  useHatchId,
} from "./heat-cells.js"
import { useActiveCell } from "./heat-keys.js"
import {
  cutLabel,
  GUTTER_GAP,
  heatGeometry,
  rowGutter,
  rowStepOf,
  RING_ROOM,
  type CellAt,
  type CellBox,
  type HeatGeometry,
} from "./heat-layout.js"

export interface HeatGridProps {
  /** Names the grid: the plot's accessible name and the caption of its table. */
  label: string
  /** What the rows are ("Day"): the head of the table's first column. */
  categoryLabel: string
  /** The columns from the left (an hour of the day, a weekday), each a key of the rows' values. */
  columns: readonly HeatGridColumn[]
  /**
   * The rows from the top, each a `ChartPoint` with one value per column key: a missing key is an
   * unknown value, hatched, never a 0.
   */
  rows: readonly ChartPoint[]
  /** What the values are; default counts. */
  unit?: ChartUnit
  /**
   * `"incident"`: the cells count open incidents and take the red bands, the one red a chart
   * draws. Every other grid takes the blue ramp; another kind, or incidents in a unit other than
   * counts, throws.
   */
  kind?: "incident"
  className?: string
}

/** The grid as laid out for one render: its bands, its geometry once measured, its active cell. */
type HeatGridState = ReturnType<typeof useHeatGrid>

/**
 * The grid's ramp, bands and layout at the measured `width` (`null` before it is measured): the
 * ramp checked first, so a kind a grid does not draw throws before anything renders; the geometry
 * once the width is known, the drawing's height held before it.
 */
function useHeatGrid(
  { label, columns, rows, unit = "count", kind }: HeatGridProps,
  width: number | null,
  labelPx: number,
) {
  const ramp = heatRampOf(label, kind, unit)
  const values = rows.flatMap((row) => columns.map((c) => chartValueOf(row.values[c.key] ?? null)))
  const labels = rows.map((row) => row.label)
  const gutter = width ? rowGutter(labels, width, labelPx) : 0
  const geometry = width
    ? heatGeometry({ width, labelPx }, rows.length, columns.length, gutter)
    : null
  const start = { row: 0, column: 0 }
  const keys = useActiveCell(rows.length, columns.length, (x, y) => geometry?.cellAt(x, y) ?? start)
  const foot = geometry ? geometry.foot : RING_ROOM + rows.length * rowStepOf(labelPx)
  const bands = heatBands(values, unit)
  return {
    ramp,
    unit,
    labelPx,
    bands,
    digits: heatDigits(bands),
    unknown: values.includes(null),
    plot: geometry && width ? { geometry, width } : null,
    total: foot + POINT_AXIS,
    ...keys,
  }
}

/**
 * Where the tooltip stands: beside the cell `box` on the side of the drawing `width` wide with
 * more room, under the cell in the grid's upper half and over it in the lower, so it never covers
 * the cell or runs past a 360 px view.
 */
function tooltipPlace(box: CellBox, width: number, total: number, below: boolean): CSSProperties {
  const x = box.x + box.width / 2
  const side = x <= width / 2 ? { left: x + 8 } : { right: width - x + 8 }
  return { ...side, ...(below ? { top: box.y + box.height + 4 } : { bottom: total - box.y + 4 }) }
}

/** The active cell's figures: its row, then its value beside its band's key and its column. */
function CellFigures({
  grid,
  row,
  column,
}: {
  grid: HeatGridState
  row: ChartPoint
  column: HeatGridColumn
}) {
  const words = useUiMessages()
  const locale = useUiLocale()
  const value = row.values[column.key] ?? null
  return (
    <>
      <p className="m-0 font-semibold break-words">{row.description ?? row.label}</p>
      <p className="m-0 flex items-center gap-1.5">
        <HeatSwatch ramp={grid.ramp} step={bandOf(grid.bands, value, grid.unit)?.step ?? null} />
        <span className="font-semibold tabular-nums">
          {valueTextAt(value, grid.unit, words, { locale, digits: grid.digits }).shown}
        </span>
        <span className="text-muted-foreground min-w-0 break-words">
          {column.description ?? column.label}
        </span>
      </p>
    </>
  )
}

/**
 * The active cell's figures over the grid, a sighted reader's view of its row in the table; a
 * screen reader reads the table.
 */
function HeatTooltip({ grid, rows, columns }: Pick<HeatPlotProps, "grid" | "rows" | "columns">) {
  const { active, plot } = grid
  const row = active ? rows[active.row] : undefined
  const column = active ? columns[active.column] : undefined
  if (!active || !plot || !row || !column) return null
  const below = active.row < rows.length / 2
  return (
    <div
      aria-hidden="true"
      data-slot="chart-tooltip"
      className={cn(TOOLTIP, "max-w-[calc(50%-0.5rem)]")}
      style={tooltipPlace(plot.geometry.cell(active), plot.width, grid.total, below)}
    >
      <CellFigures grid={grid} row={row} column={column} />
    </div>
  )
}

/** What the drawing and the tooltip get: the grid's state and its data. */
interface HeatPlotProps {
  grid: HeatGridState
  rows: readonly ChartPoint[]
  columns: readonly HeatGridColumn[]
}

/** The row labels in the gutter, each cut short to it, centred on its row. */
function RowAxis({
  rows,
  geometry,
  labelPx,
}: {
  rows: readonly ChartPoint[]
  geometry: HeatGeometry
  labelPx: number
}) {
  const room = geometry.left - GUTTER_GAP
  return (
    <g data-slot="heat-row-axis">
      {rows.map((row, r) => (
        <text
          key={row.key}
          x={room}
          y={geometry.top + (r + 0.5) * geometry.rowStep}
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

/**
 * One row's cells, each in its value's band, hatched where its value is unknown; cells too narrow
 * for an edge of their own draw edge to edge inside one frame around the row.
 */
function HeatRow({
  row,
  index,
  columns,
  geometry,
  bands,
  unit,
  ramp,
  hatch,
}: {
  row: ChartPoint
  index: number
  columns: readonly HeatGridColumn[]
  geometry: HeatGeometry
  bands: readonly HeatBand[]
  unit: ChartUnit
  ramp: HeatRamp
  hatch: string
}) {
  const first = geometry.cell({ row: index, column: 0 })
  const last = geometry.cell({ row: index, column: columns.length - 1 })
  return (
    <g data-slot="heat-row">
      {columns.map((column, c) => (
        <HeatCell
          key={column.key}
          box={geometry.cell({ row: index, column: c })}
          ramp={ramp}
          step={bandOf(bands, row.values[column.key] ?? null, unit)?.step ?? null}
          hatch={hatch}
        />
      ))}
      {columns.length > 0 && isDense(first) && <RowFrame first={first} last={last} />}
    </g>
  )
}

/** The drawing: the row labels, a cell per value, the active cell's ring, the column labels. */
function HeatPlot({ grid, rows, columns }: HeatPlotProps) {
  const hatch = useHatchId()
  if (!grid.plot) return null
  const { geometry, width } = grid.plot
  const active: CellAt | null = grid.active
  return (
    <PlotSvg width={width} total={grid.total}>
      <HatchPattern id={hatch} />
      <RowAxis rows={rows} geometry={geometry} labelPx={grid.labelPx} />
      {rows.map((row, index) => (
        <HeatRow
          key={row.key}
          row={row}
          index={index}
          columns={columns}
          geometry={geometry}
          bands={grid.bands}
          unit={grid.unit}
          ramp={grid.ramp}
          hatch={hatch}
        />
      ))}
      {active && <ActiveRing box={geometry.cell(active)} />}
      <PointAxis
        placed={placeLabels(
          columns.map((column) => column.label),
          geometry.columnCenter,
          geometry.columnStep,
          0,
          width,
        )}
        points={columns}
        y={grid.total - 6}
      />
    </PlotSvg>
  )
}

/**
 * A heat grid in the Pulse look, React and SVG: rows by columns of cells (weekdays by hours,
 * processes by days), each a value in the grid's `unit` drawn in one of at most five bands of the
 * blue ramp (`--chart-1` to `--chart-5`), in round steps from zero to the highest value, the
 * highest values on the strongest step; a grid of open incidents (`kind: "incident"`) takes the
 * red bands instead. A legend above names each band's bounds; an unknown value is hatched, never
 * the lightest band, and a lower bound draws in its bound's band, the top band then naming no end
 * (`≥ 10`). The grid is one tab stop: hovering a cell, or the arrow keys, Home and End (with Ctrl
 * or Cmd the grid's first and last cell) on it, shows the cell's exact figure in a tooltip; a
 * screen reader reads the grid as its table. Under forced colours each cell says its band by a
 * mark that fills it from its foot. It fills its container's width, measured, and never runs past
 * it.
 */
export function HeatGrid(props: HeatGridProps) {
  const { label, categoryLabel, columns, rows, className } = props
  const [attach, width, labelPx] = useChartWidth()
  const grid = useHeatGrid(props, width, labelPx)
  return (
    <div data-slot="heat-grid" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <HeatLegend
        bands={grid.bands}
        ramp={grid.ramp}
        unit={grid.unit}
        digits={grid.digits}
        unknown={grid.unknown}
      />
      <div ref={attach} className="relative min-w-0">
        <div
          role="group"
          aria-label={label}
          tabIndex={0}
          className={PLOT_TARGET}
          style={{ height: grid.total }}
          {...grid.handlers}
        >
          <HeatPlot grid={grid} rows={rows} columns={columns} />
        </div>
        <HeatTooltip grid={grid} rows={rows} columns={columns} />
      </div>
      <ChartTable
        label={label}
        categoryLabel={categoryLabel}
        series={columns.map((c) => ({ key: c.key, label: c.description ?? c.label }))}
        points={rows}
        unit={grid.unit}
        digits={grid.digits}
      />
    </div>
  )
}
