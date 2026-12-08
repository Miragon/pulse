import { formatCount } from "@miragon/pulse-ui"
import {
  CauseLists,
  CauseScope,
  type CauseFilterData,
  type CauseListsData,
  type CauseListsGroupData,
} from "@miragon/pulse-screens"
import { useCausesWords, type CausesWords } from "../../messages/causes-words.js"
import type { ScreenCopy } from "../slots.js"
import { causeColumns, causeRowLabel, type CauseRow } from "./cause-columns.js"
import { countText, UnknownEngines } from "./cause-figures.js"
import { processFoot, ProcessHead, ShowOlder, type CauseProcessContext } from "./cause-process.js"
import type { InboxSlots, InboxTableGroup } from "./inbox-slots.js"

export interface IncidentsByCauseProps {
  /**
   * The engines' cause lists merged (`CauseLists.merged` of `@miragon/pulse-screens`, one engine's
   * too): each engine it read, or could not, its processes and their causes in the screen's order.
   */
  readonly causes: CauseListsData
  /** The filter every list was read with: what it narrows decides the counts and the feet. */
  readonly filter: CauseFilterData
  /** The engines whose answer is still out: named in a quiet line, their rows join when it comes. */
  readonly reading?: readonly string[]
  /** An element's name where the surface read it (its diagram); without one its id shows alone. */
  readonly elementName?: (cause: CauseListsGroupData) => string | undefined
  /** Reads the incidents raised before `before`, the oldest the stopped reads held ("Show older"). */
  readonly onOlder: (before: string) => void
  /** Clears the filters that left no cause: the empty state's way out. */
  readonly onClear?: () => void
  readonly slots: InboxSlots
}

/** A process's key in its tenant, as the merge joins them. */
const processIdOf = ({ bpmnProcessId, tenantId }: { bpmnProcessId: string; tenantId?: string }) =>
  JSON.stringify([bpmnProcessId, tenantId ?? null])

/** Every engine in view: those the list holds, read or not, and those still reading. */
const enginesOf = (causes: CauseListsData, reading: readonly string[]) => [
  ...new Set([...causes.engines.map(({ engine }) => engine), ...reading]),
]

/** Whether the filter narrows the list at all (the engine is the view's, never a filter). */
const filtered = (filter: CauseFilterData) =>
  Object.values(filter).some((value) => value !== undefined)

/**
 * The sum the list stands on, as the engine screen words its scope: the open root incidents of the
 * heads in their processes, on how many engines it counted where it spans several, every version,
 * the last hour; where a read stopped, that the causes are grouped from the newest incidents.
 */
function SummaryLine({ causes, engines }: { causes: CauseListsData; engines: readonly string[] }) {
  const t = useCausesWords()
  const { totals } = causes
  const summary = t("list.summary", {
    incidents: countText(totals.incidents, totals.incidentsAtLeast),
    processes: formatCount(totals.processes),
    read: formatCount(totals.engines),
    engines: engines.length > 1 ? formatCount(engines.length) : undefined,
    lastHour: countText(totals.lastHour, totals.lastHourAtLeast),
  })
  return <p>{causes.complete ? summary : `${summary} ${t("list.stopped")}`}</p>
}

/**
 * Above the table: the summary where a process heads anything; in a view narrowed past process and
 * tenant whose read stopped, the way to older incidents alone (its heads count the read, so no
 * sentence says how many it grouped); the engines still reading; and each cluster that lists no
 * process to Pulse, whose incidents are unknown, never 0.
 */
function Summary({
  props,
  context,
  engines,
}: {
  props: IncidentsByCauseProps
  context: CauseProcessContext
  engines: readonly string[]
}) {
  const { causes, filter, reading = [] } = props
  const { t } = context
  return (
    <div className="text-muted-foreground flex flex-col gap-1" data-part="causes-summary">
      {causes.processes.length > 0 && <SummaryLine causes={causes} engines={engines} />}
      {CauseScope.narrowsPastProcess(filter) && !causes.complete && causes.olderBefore !== null && (
        <p data-part="causes-older">
          <ShowOlder context={context} />
        </p>
      )}
      {reading.length > 0 && (
        <p data-part="causes-reading">{t("list.reading", { engines: reading.join(", ") })}</p>
      )}
      <UnknownEngines causes={causes} t={t} />
    </div>
  )
}

/** What the table says without a cause: of the filter, of the engines read, or of every engine. */
function emptyText(t: CausesWords, props: IncidentsByCauseProps, engines: readonly string[]) {
  const read = props.causes.totals.engines
  if (filtered(props.filter)) return t("list.noMatch")
  if (read < engines.length) return t("list.noneRead", { engines: formatCount(read) })
  return engines.length === 1
    ? t("list.noneOn", { engine: engines[0] })
    : t("list.none", { engines: formatCount(engines.length) })
}

/**
 * The groups of the table: a head per process, its causes as rows, its foot where it has one. A
 * search changes no count and the list keeps every head, so a process shows where the search finds
 * one of its causes or names the process itself (its key, name or tenant, the builder's rule
 * `CauseScope.findsProcess`, which an empty search meets for every process), even where the read
 * held none of its incidents; a search that finds neither in any process leaves the table empty.
 */
function groupsOf(
  causes: CauseListsData,
  context: CauseProcessContext,
): InboxTableGroup<CauseRow>[] {
  const text = CauseScope.searched(context.filter)
  return causes.processes.flatMap((process) => {
    const key = processIdOf(process)
    const rows = causes.groups
      .filter((cause) => processIdOf(cause) === key)
      .map((cause) => ({ cause, process }))
    if (rows.length === 0 && !CauseScope.findsProcess(text, process)) return []
    const head = <ProcessHead process={process} context={context} />
    return [{ key, head, rows, foot: processFoot(process, context) }]
  })
}

/** What a row's copy holds: its newest message, named as its start where the list may have cut it. */
function copyOf({ cause }: CauseRow, t: CausesWords): ScreenCopy {
  const label = CauseLists.mayBeCut(cause) ? t("cause.messageStart") : t("cause.message")
  return { text: cause.message, label }
}

/**
 * The open root incidents of every engine in view by process and cause (the incident screen's list
 * mode, D10 point 11): one table over the surface's grouped table, a head per process (its name and
 * key, its tenant, its open root incidents with the kit's alarm icon and words, its last hour),
 * under it a row per cause in the screen's order (what fails now first), its element, type, newest
 * message, engines (across engines), last hour, newest and incidents, and a foot where the process
 * holds more causes than it shows or an engine's read stopped. Each count is the list's: exact
 * where its read was complete, else `≥ n`, never a sum of capped groups for a total. A row opens
 * its cause and copies its newest message as the list holds it (its first 300 characters). Above
 * it the summary, the engines still reading and those whose counts are unknown; an engine that
 * failed adds no row and no count, and an empty table says on how many engines it counted, or that
 * nothing matches the filters, never where nothing was read.
 */
export function IncidentsByCause(props: IncidentsByCauseProps) {
  const t = useCausesWords()
  const { causes, filter, reading = [], elementName = () => undefined, slots, onClear } = props
  const engines = enginesOf(causes, reading)
  const context: CauseProcessContext = { causes, filter, t, slots, onOlder: props.onOlder }
  const columns = { t, Id: slots.Id, across: engines.length > 1, elementName }
  const { GroupedTable, causeLinkOf } = slots
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-part="incidents-by-cause">
      <Summary props={props} context={context} engines={engines} />
      {causes.totals.engines > 0 && (
        <GroupedTable<CauseRow>
          name="causes"
          label={t("list.label")}
          columns={causeColumns(columns)}
          groups={groupsOf(causes, context)}
          rowKey={({ cause }) => JSON.stringify([processIdOf(cause), cause.key])}
          onOpen={({ cause }, how) => {
            slots.onCause(cause, how)
          }}
          {...(causeLinkOf === undefined
            ? {}
            : { linkOf: ({ cause }: CauseRow) => causeLinkOf(cause) })}
          rowLabel={(row) => causeRowLabel(row, columns)}
          copyOf={(row) => copyOf(row, t)}
          copyHint={t("cause.copyHint", { length: formatCount(CauseLists.MESSAGE_LENGTH) })}
          empty={emptyText(t, props, engines)}
          {...(onClear !== undefined && filtered(filter)
            ? { emptyAction: { label: t("list.clear"), onClick: onClear } }
            : {})}
        />
      )}
    </div>
  )
}
