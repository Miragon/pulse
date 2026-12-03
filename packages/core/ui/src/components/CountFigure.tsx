import type { ReactNode } from "react"
import { Icon } from "../kit/icon.js"
import { TONE_ICON } from "../lib/tone-utils.js"
import { cn } from "../lib/utils.js"
import type { Situation } from "../tones/index.js"
import { TONE_GLYPH, toneOf, type PageAlarm } from "./page-alarm.js"

export type CountFigureProps = {
  /** The figure, formatted (`formatNumber`, `formatCount`): it stays in the foreground. */
  children: ReactNode
  className?: string
} & (
  | {
      situation?: undefined
      label?: undefined
      /**
       * The page's own alarm (`{ tone: "warning", label: "Past the delivery date" }`): its tone's
       * icon of its own shape before the figure, its words read after it and in the figure's
       * title. Left out, or `null` as JSON writes none, the figure is a plain count.
       */
      alarm?: PageAlarm | null
    }
  | {
      /**
       * What the figure counts when it alarms (`openIncident`, `jobWithoutRetries`): its tone
       * (`SITUATION_TONES`) draws the tone's icon of its own shape before the figure. A situation
       * that does not alarm draws nothing.
       */
      situation: Situation
      /** Why it alarms, in words for a screen reader ("No retries left"), read after the figure. */
      label: string
      alarm?: null
    }
)

/**
 * A count as a plain figure (invariant 6: numbers stay neutral): the figure in the foreground in
 * tabular digits, never in a tone's colour or on a tint. An alarming count (an open incident, a
 * job without retries, a page's own `alarm`) draws its tone's 16 px icon of its own shape before
 * the figure (a circled cross for danger, a triangle for warning) and says why it alarms in words
 * a screen reader reads after the figure; a page's alarm shows its words in the title too. For a
 * figure in a table cell, a fact or a KPI tile; on its line's baseline, the icon centred beside
 * it. `CountBadge` is its pill, for a count at the end of a row.
 */
export function CountFigure({ children, situation, label, alarm, className }: CountFigureProps) {
  const tone = toneOf("CountFigure", situation, alarm)
  const glyph = TONE_GLYPH[tone]
  const words = alarm?.label ?? label
  return (
    <span
      data-slot="count-figure"
      data-tone={tone}
      title={alarm?.label}
      className={cn("inline-flex items-baseline gap-1.5 tabular-nums", className)}
    >
      {glyph && <Icon icon={glyph} className={cn(TONE_ICON[tone], "self-center")} />}
      <span>{children}</span>
      {glyph && words && <span className="sr-only">{words}</span>}
    </span>
  )
}
