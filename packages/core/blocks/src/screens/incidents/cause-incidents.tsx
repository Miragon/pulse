import { formatCount, formatInstant, shortId } from "@miragon/pulse-ui"
import type { CauseCountData, CauseListsData, ScreenTarget } from "@miragon/pulse-screens"
import { useCausesWords, type CausesWords } from "../../messages/causes-words.js"
import { InstanceTime } from "../instance/instance-time.js"
import type { InstanceMoreSlot } from "../process/instance-table.js"
import { LoadMore, useFocusAfterMore } from "../process/load-more.js"
import type { ScreenTableColumn } from "../slots.js"
import { countText, Message, StillReading, UnknownEngines } from "./cause-figures.js"
import { CauseHead, summedAtElement } from "./cause-head.js"
import type { CauseIncidentRow, InboxSlots } from "./inbox-slots.js"

export interface CauseIncidentsProps {
  /**
   * The engines' cause lists at one cause merged (`CauseLists.merged` of their first pages, whose
   * filter names its element, type and message): its groups are the cause in each process it lies
   * in, its totals its incidents read.
   */
  readonly causes: CauseListsData
  /**
   * Each engine's count at the cause's element of its type by the engine's name (its first page's
   * `cause.atElement`), `null` where the count failed: summed over the engines read, a lower bound
   * where one stopped counting, unknown where an engine read gives none, never 0. An engine not read
   * at all counts nothing, and the head says on how many engines it counted.
   */
  readonly atElement: ReadonlyMap<string, CauseCountData | null>
  /** The cause's incidents read so far, newest first across the engines, each with its engine. */
  readonly rows: readonly CauseIncidentRow[]
  /**
   * The engines whose answer is still out: named in a quiet line and counted among the engines in
   * view, so the head says on how many engines it counted until they answer; their rows join then.
   */
  readonly reading?: readonly string[] | undefined
  /** The element's name where the surface read it; without one its id shows. */
  readonly elementName?: string | undefined
  /** The next page while one follows: Load more under the rows, what the surface says beside it. */
  readonly more?: InstanceMoreSlot | undefined
  readonly slots: Pick<InboxSlots, "Table" | "Id" | "onOpen" | "linkOf">
}

/** A version the engine no longer answers: said so, never a number. */
function VersionUnknown({ t }: { readonly t: CausesWords }) {
  return (
    <span className="text-muted-foreground" title={t("incidents.versionGone")} data-part="version">
      {t("incidents.versionUnknown")}
    </span>
  )
}

/**
 * The columns a cause's rows add where it spans more than one: the engine each was read on, and the
 * process it lies in, by its name where the engine names it.
 */
function spanColumns(
  t: CausesWords,
  causes: CauseListsData,
): ScreenTableColumn<CauseIncidentRow>[] {
  const engine: ScreenTableColumn<CauseIncidentRow> = {
    key: "engine",
    label: t("incidents.column.engine"),
    cell: (row) => row.engine,
    hideBelow: "40rem",
  }
  const process: ScreenTableColumn<CauseIncidentRow> = {
    key: "process",
    label: t("incidents.column.process"),
    cell: ({ incident }) => incident.definition.name ?? incident.definition.bpmnProcessId,
    hideBelow: "40rem",
  }
  return [
    ...(causes.engines.length > 1 ? [engine] : []),
    ...(causes.processes.length > 1 ? [process] : []),
  ]
}

/**
 * The columns of a cause's rows: where it spans several, the engine and the process, then the
 * instance, the version (unknown where the engine no longer holds it), when it was raised and the
 * message on one line. A region narrower than 40rem keeps the instance, the time and the message.
 */
function columnsOf(
  t: CausesWords,
  slots: CauseIncidentsProps["slots"],
  causes: CauseListsData,
): ScreenTableColumn<CauseIncidentRow>[] {
  const { Id } = slots
  return [
    ...spanColumns(t, causes),
    {
      key: "instance",
      label: t("incidents.column.instance"),
      cell: ({ incident }) => <Id id={incident.instanceId} label={t("id.instance")} />,
    },
    {
      key: "version",
      label: t("incidents.column.version"),
      cell: ({ incident: { definition } }) =>
        definition.version === undefined ? (
          <VersionUnknown t={t} />
        ) : (
          t("incidents.version", { version: definition.version })
        ),
      hideBelow: "40rem",
    },
    {
      key: "raised",
      label: t("incidents.column.raised"),
      cell: ({ incident }) => <InstanceTime iso={incident.createdAt} />,
    },
    {
      key: "message",
      label: t("incidents.column.message"),
      cell: ({ incident }) => <Message text={incident.message} part="incident-message" />,
    },
  ]
}

/**
 * Under a cause's rows: how many of its incidents read show (`≥ n` where a read stopped), Load more
 * while a page follows (the focus on to the page's first row once it shows), and beside it what the
 * surface says, given the way to ask again.
 */
function CauseFooter({
  causes,
  shown,
  more,
}: {
  readonly causes: CauseListsData
  readonly shown: number
  readonly more: InstanceMoreSlot | undefined
}) {
  const t = useCausesWords()
  const { button, ask, again } = useFocusAfterMore(shown)
  const { totals } = causes
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-part="cause-more">
      {t("incidents.shown", {
        shown: formatCount(shown),
        total: countText(totals.incidents, totals.incidentsAtLeast),
      })}
      {more && (
        <LoadMore
          ref={button}
          busy={more.busy}
          onMore={() => {
            ask()
            more.onMore()
          }}
        />
      )}
      {more?.beside?.(() => {
        again()
        more.onMore()
      })}
    </span>
  )
}

/** What a row opens: its instance with the incident in focus, on the engine it was read on. */
const targetOf = ({ engine, incident }: CauseIncidentRow): ScreenTarget => ({
  kind: "instance",
  engine,
  instanceId: incident.instanceId,
  incidentId: incident.id,
})

/**
 * A cause's incidents (the incident screen's cause mode, D10 point 11): its head (its type at its
 * element in its processes, its newest message, whole where its row is read, with its root cause,
 * its count at the element of its type over every version, with its message and in the last hour,
 * each `≥ n` where a read or a count stopped, unknown where an engine could not count, and on how
 * many engines they were counted where one was not read) and its incidents newest first over the
 * surface's table, their engine (across engines), process (where it lies in several), instance,
 * version (said unknown where the engine no longer holds it), when each was raised and its message.
 * A row opens its instance with the incident in focus and copies the incident's id; under the rows
 * how many of the cause's incidents read show, and Load more while a page follows. An engine still
 * reading is named in a quiet line and counted among the engines in view, never as 0. Where no
 * engine was read it shows no head and no table, only each cluster that lists no process to Pulse
 * and the engines still reading.
 */
export function CauseIncidents(props: CauseIncidentsProps) {
  const { causes, rows, more, slots, reading = [] } = props
  const t = useCausesWords()
  const across = causes.engines.length > 1
  const { Table, linkOf } = slots
  if (causes.totals.engines === 0) {
    return (
      <div className="text-muted-foreground flex flex-col gap-1" data-part="cause-incidents">
        <UnknownEngines causes={causes} t={t} />
        <StillReading reading={reading} t={t} />
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-part="cause-incidents">
      <CauseHead
        causes={causes}
        atElement={summedAtElement(causes.engines, props.atElement)}
        rows={rows}
        elementName={props.elementName}
        reading={reading}
      />
      <Table<CauseIncidentRow>
        name="cause-incidents"
        label={t("incidents.label")}
        columns={columnsOf(t, slots, causes)}
        rows={rows}
        rowKey={({ engine, incident }) => JSON.stringify([engine, incident.id])}
        onOpen={(row, how) => {
          slots.onOpen(targetOf(row), how)
        }}
        {...(linkOf === undefined
          ? {}
          : { linkOf: (row: CauseIncidentRow) => linkOf(targetOf(row)) })}
        rowLabel={({ engine, incident }) =>
          t(across ? "incidents.rowOn" : "incidents.row", {
            instance: shortId(incident.instanceId),
            engine,
            time: formatInstant(incident.createdAt),
          })
        }
        copyOf={({ incident }) => ({ text: incident.id, label: t("id.incident") })}
        empty={t("incidents.none")}
        footer={<CauseFooter causes={causes} shown={rows.length} more={more} />}
      />
    </div>
  )
}
