import { arrowPath, type BoundArrow } from "./bound-marks.js"
import { BOUND_CUT_FILL, BOUND_FILL, BOUND_MARK, BOUND_ON_MARK } from "./chart-series.js"

/**
 * One lower bound's arrow on the plot: filled in its role, on a ground of the surface 1 px around
 * it (its stroke, painted under its fill, its joins round, so it ends 1 px past the head's corners
 * as `arrowBox` says), so it reads over a bar, a line or a cell; cut out of a filled mark it lies
 * on, in the surface.
 */
export function BoundMark({ arrow }: { arrow: BoundArrow }) {
  return (
    <path
      data-slot="chart-bound"
      d={arrowPath(arrow)}
      fill={arrow.onMark ? BOUND_CUT_FILL : BOUND_FILL}
      paintOrder="stroke"
      strokeLinejoin="round"
      className={arrow.onMark ? BOUND_ON_MARK : BOUND_MARK}
    />
  )
}

/** The arrows of a plot's lower bounds, over its marks; none where it holds none. */
export function BoundMarks({ arrows }: { arrows: readonly BoundArrow[] }) {
  if (arrows.length === 0) return null
  return (
    <g data-slot="chart-bounds">
      {arrows.map((arrow, i) => (
        <BoundMark key={i} arrow={arrow} />
      ))}
    </g>
  )
}
