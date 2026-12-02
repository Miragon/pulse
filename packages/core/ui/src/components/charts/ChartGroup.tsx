import { useCallback, useMemo, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { cn } from "../../lib/utils.js"
import { PANEL_COLUMNS } from "../PanelGrid.js"
import { ChartGroupContext } from "./chart-axis.js"
import { heldAxes, heldRooms, sharedAxesOf, type GroupedAxis } from "./chart-domain.js"
import { PLOT_HEIGHT } from "./chart-skeleton.js"

export interface ChartGroupProps {
  /** Names the group: its accessible name, which a screen reader reads before each chart's. */
  label: string
  /**
   * How many charts stand side by side where the group has the room: 1 (default, each chart
   * under the one before, their time axes one above the other), 2 from 600 px of the group's own
   * width, 3 from 900 px (2 between); below 600 px always one, as a `PanelGrid`'s panels. A group
   * of one cell (one child of the group, a chart or its section) draws it across the row.
   */
  columns?: 1 | 2 | 3
  /**
   * Every chart's plot height in px, default 160: one value axis needs one height. A chart that
   * names another throws, in a group of one chart too.
   */
  height?: number
  /**
   * The charts, each a `BarChart` or a `LineChart` at any depth: in the `SectionState` that reads
   * it, under a `SectionHeading` that names it.
   */
  children: ReactNode
  className?: string
}

/**
 * How many cells the grid holds, counted once it is attached and again, before the browser
 * paints, whenever a cell comes or goes; `null` until counted (a server's render).
 */
function useCellCount() {
  const [cells, setCells] = useState<number | null>(null)
  const grid = useCallback((node: HTMLDivElement) => {
    setCells(node.childElementCount)
    const observer = new MutationObserver(() => {
      flushSync(() => setCells(node.childElementCount))
    })
    observer.observe(node, { childList: true })
    return () => observer.disconnect()
  }, [])
  return [grid, cells] as const
}

/**
 * Charts as small multiples: a named group (`role="group"`) that lays out its charts, one under
 * the other or `columns` side by side, gives the charts of one unit one value axis, round steps
 * over the largest max and the smallest min any of them draws, starts every plot after the
 * widest value axis' labels, and lays the charts' points on one point axis joined by key, so
 * their days line up on one time axis: counts and a duration as two charts, each with its own
 * unit and axis (K6 of #768), never a second axis on one chart, or more series than the ramp
 * holds split over charts of one axis. A point one chart lacks draws as unknown there; a chart
 * whose points join no order with the earlier charts' draws them as it would alone, the group
 * lining up only the charts that join, so no read fails a chart through the point axis. A lower
 * bound counts at its bound, which its bar reaches; an unknown value counts not at all, so no
 * chart's axis grows for a value nobody read; a chart counts from its first drawing on, so one
 * whose section still reads its first answer, or failed before it read, sets nothing. In columns
 * every legend holds the tallest one's room, so the plots of a row start on one line. Each chart
 * keeps its own legend, tooltip, table, references, stack and section state, and the group adds
 * nothing up across them: its charts may count different things. Every chart takes the group's
 * height, and every plot the largest room any of them keeps under its lowest tick's line (a bar
 * chart's for a lower bound's arrow under a bar below zero, `footRoom`), so the zero line stays on
 * one row of each plot and equal values stand equally tall. A group of one chart draws as the
 * chart alone, across the row in any columns, whatever order or keys a read brings its points.
 */
export function ChartGroup({
  label,
  columns = 1,
  height = PLOT_HEIGHT,
  children,
  className,
}: ChartGroupProps) {
  const [axes, setAxes] = useState<ReadonlyMap<string, GroupedAxis>>(() => new Map())
  const report = useCallback((id: string, axis: GroupedAxis | undefined) => {
    setAxes((held) => heldAxes(held, id, axis))
  }, [])
  const [rooms, setRooms] = useState<ReadonlyMap<string, number>>(() => new Map())
  const reportRoom = useCallback((id: string, room: number | undefined) => {
    setRooms((held) => heldRooms(held, id, room))
  }, [])
  const [grid, cells] = useCellCount()
  const side = cells === 1 ? 1 : columns
  const value = useMemo(() => {
    const shared = sharedAxesOf(axes)
    const room = Math.max(0, ...rooms.values())
    return { height, report, reportRoom, room, ...shared, legend: side > 1 ? shared.legend : 0 }
  }, [height, report, reportRoom, axes, rooms, side])
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="chart-group"
      className={cn("@container/panels min-w-0", className)}
    >
      <div ref={grid} className={cn("gap-section grid grid-cols-1", PANEL_COLUMNS[side])}>
        <ChartGroupContext.Provider value={value}>{children}</ChartGroupContext.Provider>
      </div>
    </div>
  )
}
