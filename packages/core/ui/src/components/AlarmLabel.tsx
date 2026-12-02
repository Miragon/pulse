import { CircleX, TriangleAlert, type LucideIcon } from "lucide-react"
import { Icon } from "../kit/icon.js"
import { TONE_ICON } from "../lib/tone-utils.js"
import { cn } from "../lib/utils.js"
import { alarmToneOf, type PageAlarm } from "./page-alarm.js"
import { ICON_ONLY_BELOW } from "./StateLabel.js"

/**
 * The alarm's shape by its tone, as a figure and a badge draw it (a circled cross, a triangle):
 * every tone of an alarm has one, so the label always draws its icon.
 */
const GLYPH: Readonly<Record<PageAlarm["tone"], LucideIcon>> = {
  danger: CircleX,
  warning: TriangleAlert,
}

export interface AlarmLabelProps {
  /**
   * The page's own alarm (`{ tone: "danger", label: "SLA breached" }`): its tone's icon of its
   * own shape (a circled cross for danger, a triangle for warning) and its words.
   */
  alarm: PageAlarm
  /** As a `StateLabel`'s: below this container width the icon alone, its words read and in its title. */
  iconOnlyBelow?: "sm" | "md"
  className?: string
}

/**
 * A page's own alarm as a state (owner decision K3 of #768), a `StateLabel` of the page's words,
 * drawn as one: the alarm's 16 px icon of its own shape in its tone and its words in the
 * foreground, in the title too, no pill, no dot, no edge, never green and never a tint. For a
 * state no engine situation names, a shipment past its delivery date, in a table cell or a list;
 * in a narrow table it may show its icon alone (`iconOnlyBelow`), its words still read by a screen
 * reader and in its title. A page without types that hands it another tone, or no words, gets a
 * RangeError, which fails its section alone.
 */
export function AlarmLabel({ alarm, iconOnlyBelow, className }: AlarmLabelProps) {
  const tone = alarmToneOf("AlarmLabel", alarm)
  return (
    <span
      data-slot="alarm-label"
      data-tone={tone}
      title={alarm.label}
      className={cn("text-dense inline-flex min-w-0 items-baseline gap-1.5", className)}
    >
      <Icon icon={GLYPH[tone]} className={cn(TONE_ICON[tone], "self-center")} />
      <span
        className={cn(
          "text-foreground min-w-0 truncate",
          iconOnlyBelow && ICON_ONLY_BELOW[iconOnlyBelow],
        )}
      >
        {alarm.label}
      </span>
    </span>
  )
}
