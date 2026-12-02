import type { ReactNode } from "react"
import { type Count, CountBadge, GROUP_CARD_INSET, cn, formatCount } from "@miragon/pulse-ui"
import { useT } from "../messages/use-t.js"

export interface GroupSummaryStat {
  value: ReactNode
  label: ReactNode
}

/**
 * Under this width of the row (42rem) its stats move onto a line of their own under the title,
 * each its label then its value, so the title keeps its share beside the count and the chevron.
 */
const NARROW = {
  stats:
    "@max-2xl/summary:order-last @max-2xl/summary:basis-full @max-2xl/summary:flex-wrap @max-2xl/summary:gap-x-3 @max-2xl/summary:gap-y-0",
  stat: "@max-2xl/summary:min-w-0 @max-2xl/summary:flex-row-reverse @max-2xl/summary:justify-end @max-2xl/summary:gap-1 @max-2xl/summary:text-left",
} as const

/** Whether a count of open incidents alarms: any, a lower bound above 0 too. */
const alarms = (count: number | { atLeast: number }) =>
  (typeof count === "number" ? count : count.atLeast) > 0

/**
 * Shared summary-row anatomy, so the grouped incident lists stay pixel-identical. In a
 * `GroupCard` the title is the card's toggle (its chevron before the name, the subline lined up
 * after it: `toggled`); without one it is a plain row. The row's one alarm sign is its incident
 * count's pill, the tone's icon of its own shape: no second icon leads the row. On the density
 * roles: a list entry's height at least, the cell's padding. The title keeps 10rem at least; in a
 * narrow row (a phone-width chat) the stats sit under it. The stats and the count take fixed
 * tracks (a stat 10rem, the count 3.5rem, its pill at the end), so they line up from row to row
 * whatever a date's or a count's width.
 */
export function GroupSummaryRow({
  title,
  titleSuffix,
  subline,
  stats = [],
  incidents,
  actions,
  toggled = false,
  className,
}: {
  /** The name, or in a `GroupCard` the card's toggle, which holds the name after its chevron. */
  title: ReactNode
  /** Inline suffix after the title, e.g. a `VersionChip`. */
  titleSuffix?: ReactNode
  /** Truncated second line under the title (the cause, in words). */
  subline?: ReactNode
  stats?: GroupSummaryStat[]
  /**
   * The group's open incidents after the stats: a neutral count pill with the incident's icon,
   * the count in words for a screen reader, never a coloured number; a lower bound (`≥ n`) where
   * a Camunda 8 cluster stopped counting; omit to render none.
   */
  incidents?: Count
  /** Action cells (a drill, a cockpit link) after the pill, beside the toggle, never inside it. */
  actions?: ReactNode
  /** The title is a `GroupCard`'s toggle: the subline lines up with the name after its chevron. */
  toggled?: boolean
  className?: string
}) {
  const t = useT()
  return (
    <div data-slot="group-summary" className={cn("@container/summary", className)}>
      <div className="px-cell py-cell min-h-entry flex flex-wrap items-center gap-x-4 gap-y-1">
        <div data-slot="group-summary-title" className="min-w-[min(10rem,100%)] flex-1">
          <div className="text-foreground text-dense flex items-center gap-2 font-semibold">
            {/* A toggle cuts its own name: an overflow around it would clip its focus ring. */}
            {toggled ? title : <span className="truncate">{title}</span>}
            {titleSuffix}
          </div>
          {/* The cause in words (an engine message), not code: no mono. */}
          {subline !== undefined && (
            <div
              className={cn(
                "text-muted-foreground text-small truncate",
                toggled && GROUP_CARD_INSET,
              )}
            >
              {subline}
            </div>
          )}
        </div>
        {stats.length > 0 && (
          <div data-slot="group-summary-stats" className={cn("flex gap-4", NARROW.stats)}>
            {stats.map((stat, i) => (
              <div
                key={i}
                className={cn(
                  "text-muted-foreground text-small flex min-w-40 flex-col text-right tabular-nums",
                  NARROW.stat,
                )}
              >
                {/* A value at 400 in the foreground: beside the name at 600 it reads as a figure,
                    never a second title (V6); its label stays quiet. */}
                <div className="text-foreground whitespace-nowrap">{stat.value}</div>
                <div>{stat.label}</div>
              </div>
            ))}
          </div>
        )}
        {incidents !== undefined && incidents !== null && (
          <span data-slot="group-summary-count" className="flex min-w-14 justify-end">
            <CountBadge
              count={incidents}
              situation={alarms(incidents) ? "openIncident" : undefined}
              label={t("procIncHeader.openIncidents", { count: formatCount(incidents) })}
            />
          </span>
        )}
        {actions}
      </div>
    </div>
  )
}
