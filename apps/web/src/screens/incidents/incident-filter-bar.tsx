import { useId, type ReactNode } from "react"
import { useIncidentTypeWords } from "@miragon/pulse-blocks"
import type { CauseListsData, CauseListsProcessData } from "@miragon/pulse-screens"
import { Button, ConditionChip, formatClock, Icon, NativeSelect, Toolbar } from "@miragon/pulse-ui"
import { CircleQuestionMarkIcon } from "lucide-react"
import { useT } from "../../messages/index.js"
import type { IncidentsFilter } from "../../router/incidents-address.js"
import { FilterSearch } from "./filter-search.js"

/** The selects' look: the version picker's, cut where the bar runs short of room. */
const SELECT = "max-w-70 cursor-pointer truncate px-1.5 max-[760px]:max-w-42"

/** A process as the filter names it: its key in its tenant, one option's value. */
const processValue = (key: string | undefined, tenant: string | undefined): string =>
  key === undefined ? "" : JSON.stringify([key, tenant ?? null])

/** A process's option: its key in its tenant and how it reads. */
interface ProcessOption {
  readonly value: string
  readonly label: string
}

/**
 * The processes the filter offers: those with open incidents on the engines read, by name, then
 * key and tenant, and the one the filter names where the read holds none of it.
 */
function processOptions(
  processes: readonly CauseListsProcessData[],
  filter: IncidentsFilter,
  t: ReturnType<typeof useT>,
): ProcessOption[] {
  const named = (key: string, name: string | undefined, tenant: string | undefined) => {
    const process = name === undefined ? key : t("screen.incidents.processOption", { name, key })
    return tenant === undefined
      ? process
      : t("screen.incidents.processInTenant", { process, tenant })
  }
  const options = new Map(
    processes.map(({ bpmnProcessId, name, tenantId }) => [
      processValue(bpmnProcessId, tenantId),
      named(bpmnProcessId, name, tenantId),
    ]),
  )
  const { bpmnProcessId: key, tenantId: tenant } = filter
  if (key !== undefined && !options.has(processValue(key, tenant))) {
    options.set(processValue(key, tenant), named(key, undefined, tenant))
  }
  return [...options]
    .map(([value, label]) => ({ value, label }))
    .sort((left, right) => left.label.localeCompare(right.label))
}

/** The filter with the process an option's value names, none for every process. */
function withProcess(filter: IncidentsFilter, value: string): IncidentsFilter {
  if (value === "") return { ...filter, bpmnProcessId: undefined, tenantId: undefined }
  const [key, tenant] = JSON.parse(value) as [string, string | null]
  return { ...filter, bpmnProcessId: key, tenantId: tenant ?? undefined }
}

/**
 * The legend of the counts behind a button beside the search, as the engine screen's: every count
 * covers all versions, what the incidents count, what `≥` marks and the order. It opens under the
 * bar and closes on Escape.
 */
function CountsLegend() {
  const t = useT()
  const legendId = useId()
  return (
    <div className="text-muted-foreground flex flex-none items-center" data-part="counts-legend">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="text-muted-foreground [anchor-name:--pulse-counts-legend]"
        popoverTarget={legendId}
        aria-label={t("screen.incidents.legend.label")}
        title={t("screen.incidents.legend.label")}
      >
        <Icon icon={CircleQuestionMarkIcon} className="size-4" />
      </Button>
      <div
        id={legendId}
        popover="auto"
        className="border-border bg-popover text-dense text-popover-foreground shadow-2 inset-auto m-0 mt-1.5 max-w-[min(28rem,calc(100vw-2rem))] rounded-md border px-3 py-2 leading-6 [position-anchor:--pulse-counts-legend] [position-area:bottom_span-left]"
      >
        <p className="font-semibold">{t("screen.incidents.legend.scope")}</p>
        <p>{t("screen.incidents.legend.incidents")}</p>
        <p>{t("screen.incidents.legend.atLeast")}</p>
        <p>{t("screen.incidents.legend.order")}</p>
      </div>
    </div>
  )
}

/** The fields a drill sets, which the bar shows as chips, in their order: Escape clears the last. */
const CHIPS = ["elementId", "signature", "before"] as const

/** The quiet word before each chip's value. */
const CHIP_WORDS = {
  elementId: "screen.incidents.element",
  signature: "screen.incidents.signature",
  before: "screen.incidents.before",
} as const

/** The last chip the filter shows, which Escape clears: none where it shows none. */
export function lastChipOf(filter: IncidentsFilter): (typeof CHIPS)[number] | undefined {
  return CHIPS.findLast((field) => filter[field] !== undefined)
}

/** The chips of what a drill narrowed the list to: an element, a message, a time. */
function Chips({
  filter,
  onFilter,
  elementName,
}: {
  readonly filter: IncidentsFilter
  readonly onFilter: (filter: IncidentsFilter) => void
  readonly elementName: (elementId: string) => string
}) {
  const t = useT()
  const label = (field: (typeof CHIPS)[number], value: string): string => {
    if (field === "before") return formatClock(value)
    return field === "elementId" ? elementName(value) : value
  }
  return CHIPS.map((field) => {
    const value = filter[field]
    return value === undefined ? null : (
      <ConditionChip
        key={field}
        prefix={t(CHIP_WORDS[field])}
        label={label(field, value)}
        onRemove={() => {
          onFilter({ ...filter, [field]: undefined })
        }}
      />
    )
  })
}

/** Whether the filter narrows the list at all: Clear filters shows then. */
const filtered = (filter: IncidentsFilter): boolean =>
  Object.values(filter).some((value) => value !== undefined)

/** Where the view stands: the engine it is narrowed to (none across engines), and those it offers. */
interface IncidentsScope {
  readonly engine?: string
  /** The engines whose navigation opens Incidents, in the navigation's order. */
  readonly engines: readonly string[]
  /** An engine picked (none: every engine): a new entry at its address, the focus kept. */
  readonly onEngine: (engine: string | undefined) => void
}

/**
 * The Engine filter (2.5): All engines, then each engine whose navigation opens Incidents in the
 * navigation's order, the one the view is narrowed to among them (the page shows the screen for
 * such an engine alone: `src/screens/screen-shown.ts`).
 */
function EngineSelect({ engine, engines, onEngine }: IncidentsScope) {
  const t = useT()
  return (
    <NativeSelect
      className={SELECT}
      aria-label={t("screen.incidents.engine")}
      value={engine ?? ""}
      onChange={(event) => {
        const picked = event.currentTarget.value
        onEngine(picked === "" ? undefined : picked)
      }}
    >
      <option value="">{t("screen.incidents.allEngines")}</option>
      {engines.map((id) => (
        <option key={id} value={id}>
          {id}
        </option>
      ))}
    </NativeSelect>
  )
}

export interface IncidentFilterBarProps {
  readonly filter: IncidentsFilter
  /** The engine the view is narrowed to and the engines it offers. */
  readonly scope: IncidentsScope
  /** The engines' lists merged: the processes and the types read, which the selects offer. */
  readonly causes: CauseListsData
  /** An element's name where the screen read it, else its id, for the element's chip. */
  readonly elementName: (elementId: string) => string
  /** A filter: the page names its entry anew. */
  readonly onFilter: (filter: IncidentsFilter) => void
  /** A process picked: a new entry of the page's history, the focus kept at the select. */
  readonly onProcess: (filter: IncidentsFilter) => void
}

/**
 * The incident screen's filter bar (2.5): the engine (every engine, or one: its address, #671
 * S7b), the process (those with open incidents on the engines read, by name, then key and tenant),
 * the incident type (the types read, in words, each dialect's own word an option of its own) and
 * the search (element, message, process: it narrows the causes, never a count), the chips of what
 * a drill set (an element, a message, a time the incidents were raised before), Clear filters
 * while any filter is set (every filter but the engine), and the legend of the counts beside the
 * search.
 */
export function IncidentFilterBar(props: IncidentFilterBarProps) {
  const { filter, causes, onFilter, onProcess } = props
  const t = useT()
  const typeWords = useIncidentTypeWords()
  const types = [...new Set([...causes.types, ...(filter.type === undefined ? [] : [filter.type])])]
  return (
    <Toolbar ariaLabel={t("screen.incidents.filters")} aside={<CountsLegend />}>
      <EngineSelect {...props.scope} />
      <NativeSelect
        className={SELECT}
        aria-label={t("screen.incidents.process")}
        value={processValue(filter.bpmnProcessId, filter.tenantId)}
        onChange={(event) => {
          onProcess(withProcess(filter, event.currentTarget.value))
        }}
      >
        <option value="">{t("screen.incidents.allProcesses")}</option>
        {processOptions(causes.processes, filter, t).map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect
        className={SELECT}
        aria-label={t("screen.incidents.type")}
        value={filter.type ?? ""}
        onChange={(event) => {
          const type = event.currentTarget.value
          onFilter({ ...filter, type: type === "" ? undefined : type })
        }}
      >
        <option value="">{t("screen.incidents.allTypes")}</option>
        {types.map((type) => (
          <option key={type} value={type}>
            {typeWords(type)}
          </option>
        ))}
      </NativeSelect>
      <FilterSearch
        filter={filter}
        onFilter={onFilter}
        label={t("screen.incidents.search")}
        placeholder={t("screen.incidents.searchPlaceholder")}
      />
      <Chips filter={filter} onFilter={onFilter} elementName={props.elementName} />
      {filtered(filter) && <ClearFilters onClear={() => onFilter({})} />}
    </Toolbar>
  )
}

/** Clears every filter of the screen. */
function ClearFilters({ onClear }: { readonly onClear: () => void }) {
  const t = useT()
  return (
    <Button type="button" variant="toolbar" size="sm" onClick={onClear}>
      {t("screen.incidents.clear")}
    </Button>
  )
}

/**
 * A cause's bar (2.4): the search of its rows (a part of an instance's or an incident's id, never a
 * count) and its ways on, the process screen where the cause lies in one process on one engine
 * (`process`) and every place its message fails (`elsewhere`).
 */
export function CauseBar({
  filter,
  onFilter,
  children,
}: {
  readonly filter: IncidentsFilter
  readonly onFilter: (filter: IncidentsFilter) => void
  readonly children: ReactNode
}) {
  const t = useT()
  return (
    <Toolbar ariaLabel={t("screen.incidents.filters")}>
      <FilterSearch
        filter={filter}
        onFilter={onFilter}
        label={t("screen.incidents.searchRows")}
        placeholder={t("screen.incidents.searchRows")}
      />
      {children}
    </Toolbar>
  )
}
