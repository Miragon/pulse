import type { ReactNode } from "react"
import { SearchField, Toolbar } from "@miragon/pulse-ui"
import type {
  InstanceListFilterData,
  InstanceScopeCode,
  ScopeCountsData,
} from "@miragon/pulse-screens"
import type { ProcessWordKey } from "../../messages/process-en.js"
import { useProcessWords } from "../../messages/process-words.js"
import { ElementChip } from "./element-chip.js"
import { InstanceFilters } from "./instance-filters.js"
import { NarrowListNotice } from "./narrow-list-notice.js"
import { ScopeSegments } from "../scope-segments.js"
import { VariableChips, type VariableFilterProps } from "./variable-chips.js"

/** A search applies once the typing pauses this long, or at once on Enter. */
const SEARCH_DELAY_MS = 400

const SCOPES = [
  { scope: "running", word: "scope.running" },
  { scope: "withIncident", word: "scope.withIncident" },
  { scope: "ended", word: "scope.ended" },
  { scope: "all", word: "scope.all" },
] as const satisfies readonly { readonly scope: InstanceScopeCode; readonly word: ProcessWordKey }[]

/**
 * The bar's parts in their one order at every width, so the tab order is the order they show in
 * (WCAG 2.4.3, no CSS `order`): the scopes, the element's chip, the search, the variable
 * conditions, the legend last. They wrap, so a part that does not fit moves to a further row
 * instead of covering another (2.4.11), the search never narrower than its field's narrowest. A
 * wide bar keeps the legend at the end of its first row (the owner's decision of 2026-12-08 on
 * #838): the filters wrap in a row of their own before it, a further row holds filters only, and
 * the legend stands in a column as wide as its button, against the bar's end and 5 px down, level
 * with the segments (the row's 2 px and the scopes' padding and border, in either density). A
 * narrow bar folds both into the toolbar's row, which wraps: the scopes on a row of their own, the
 * search with the room the others leave on its row, the legend at the end of the last row.
 */
const PARTS = {
  row: "flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 @min-[47.5rem]/bar:py-0.5 @max-[47.5rem]/bar:contents",
  scope: "flex min-w-0 items-center",
  wrap: "hidden h-0 basis-full @max-[47.5rem]/bar:block",
  chip: "@max-[47.5rem]/bar:max-w-1/2",
  search: "flex min-w-30 @max-[47.5rem]/bar:flex-1 @max-[47.5rem]/bar:[&>*]:flex-1",
  end: "self-start pt-[5px] @max-[47.5rem]/bar:contents",
  legend: "ml-auto flex items-center",
} as const

export interface InstanceFilterBarProps {
  /** The filter the list shows. */
  readonly filter: InstanceListFilterData
  /**
   * How many instances each scope holds, a count the engine stopped at as a lower bound; none where
   * the read of the filter failed, so the bar keeps its controls and says each count unknown.
   */
  readonly counts: ScopeCountsData | undefined
  /** Whether the engine listed a part of what the filter matches (`part` of the list's page). */
  readonly part?: boolean
  /** While the surface reads again: the scopes say so, and a pick shows until it lands. */
  readonly busy: boolean
  /** What the surface says of the ended and all counts, their segments' title (the editors: when they update). */
  readonly historyNote?: string | undefined
  /** An element's name, as the surface knows it (else its id), for the element's chip. */
  readonly elementName: (elementId: string) => string
  /** The variable conditions' words, the engine's variable names and the kinds it refuses. */
  readonly variables?: VariableFilterProps | undefined
  /** The surface's legend of its diagram (the blocks' `BadgeLegend`), at the bar's end. */
  readonly legend?: ReactNode
  /** The filter a pick of a scope, a search, a chip or a condition asks for. */
  readonly onFilter: (filter: InstanceListFilterData) => void
}

/**
 * The bar over a process's instance list: the scopes running, with incident, ended and all with
 * their counts, the chip of the element the list is filtered to, a search for the exact business
 * key, the variable conditions and the surface's legend, and under it the strip that asks to narrow
 * a list the engine listed a part of (`NarrowListNotice`). It asks for a filter and reads nothing.
 */
export function InstanceFilterBar(props: InstanceFilterBarProps) {
  const { filter, counts, historyNote, onFilter } = props
  const t = useProcessWords()
  return (
    <div className="contents" data-part="filter-bar">
      <Toolbar>
        <div className={PARTS.row}>
          <div className={PARTS.scope}>
            <ScopeSegments<InstanceScopeCode>
              label={t("scopes.label")}
              options={SCOPES.map(({ scope, word }) => ({ scope, label: t(word) }))}
              checked={filter.scope}
              counts={counts}
              atLeast={counts?.atLeast}
              busy={props.busy}
              notes={
                historyNote === undefined ? undefined : { ended: historyNote, all: historyNote }
              }
              onSelect={(scope) => {
                onFilter(InstanceFilters.withScope(filter, scope))
              }}
            />
          </div>
          <span aria-hidden="true" className={PARTS.wrap} />
          <ElementChip
            filter={filter}
            elementName={props.elementName}
            onFilter={onFilter}
            className={PARTS.chip}
          />
          <div className={PARTS.search}>
            <SearchField
              value={filter.businessKey ?? ""}
              onChange={(text) => {
                onFilter(InstanceFilters.withBusinessKey(filter, text))
              }}
              delayMs={SEARCH_DELAY_MS}
              placeholder={t("businessKey.placeholder")}
              aria-label={t("businessKey.search")}
            />
          </div>
          <VariableChips {...props.variables} filter={filter} onFilter={onFilter} />
        </div>
        <div className={PARTS.end}>
          <div className={PARTS.legend}>{props.legend}</div>
        </div>
      </Toolbar>
      <NarrowListNotice filter={filter} part={props.part === true} />
    </div>
  )
}
