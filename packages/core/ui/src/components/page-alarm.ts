import { CircleX, TriangleAlert, type LucideIcon } from "lucide-react"
import { SITUATION_TONES, type Situation, type ToneVariant } from "../tones/index.js"

/**
 * A page's own alarm (owner decision K3 of #768, 2026-11-30): what a page of your own alarms on
 * that no engine situation names, a late shipment or a breached SLA, in its tone and the page's
 * words. `danger` waits for a person, `warning` may still recover on its own, as the ladder of
 * `SITUATION_TONES` reads: never green, never info, never a tint. `CountFigure` and `CountBadge`
 * take it as `alarm`, `AlarmLabel` shows it as a state; a chart's one red series is
 * `kind: "alarm"`, named by the series' label.
 */
export interface PageAlarm {
  /** How it alarms: `danger` (a circled cross) or `warning` (a triangle). */
  tone: "danger" | "warning"
  /**
   * The page's words for it ("Past the delivery date"), which a screen reader reads and the
   * title shows: the icon's shape alone says how it alarms, never what about.
   */
  label: string
}

/**
 * One shape per alarming tone, so an alarm reads without its colour (forced colours, colour
 * vision): none for a tone that does not alarm.
 */
export const TONE_GLYPH: Readonly<Partial<Record<ToneVariant, LucideIcon>>> = {
  danger: CircleX,
  warning: TriangleAlert,
}

/**
 * The tone of a page's `alarm` as `component` draws it. A page without types can hand it what it
 * cannot draw, so it throws a RangeError that names the component and what it got, which fails
 * the page's section alone: no alarm at all (`AlarmLabel`'s `undefined` or `null`), an alarm
 * beside a `situation`, of another tone (green would claim "done well") or without its words.
 * `AlarmLabel`'s words name no situation, since it takes none.
 */
export function alarmToneOf(
  component: "CountFigure" | "CountBadge" | "AlarmLabel",
  alarm: unknown,
  situation?: Situation,
): PageAlarm["tone"] {
  // Object() reads no alarm (undefined, null) as an empty one, so it is refused, never a TypeError.
  const { tone, label } = Object(alarm) as { tone?: unknown; label?: unknown }
  const words = typeof label === "string" && label.trim() !== ""
  if (situation === undefined && (tone === "danger" || tone === "warning") && words) return tone
  const alone = component === "AlarmLabel"
  throw new RangeError(
    `${component} takes ${alone ? "" : "a situation or "}an alarm { tone: "danger" | "warning", label } in the page's words, never ${JSON.stringify(alone ? alarm : { situation, alarm })}.`,
  )
}

/**
 * The tone a count takes: its situation's (`SITUATION_TONES`), its page's alarm's
 * ({@link alarmToneOf}), or neutral without either; a page's `null` is no alarm, as JSON writes
 * none.
 */
export function toneOf(
  component: "CountFigure" | "CountBadge",
  situation: Situation | undefined,
  alarm: PageAlarm | null | undefined,
): ToneVariant {
  if (alarm === undefined || alarm === null) {
    return situation === undefined ? "neutral" : SITUATION_TONES[situation]
  }
  return alarmToneOf(component, alarm, situation)
}
