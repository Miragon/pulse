import { formatCount, formatInstant, formatRelativeTime } from "@miragon/pulse-ui"
import {
  CauseLists,
  type CauseListsGroupData,
  type CauseListsProcessData,
} from "@miragon/pulse-screens"
import type { ComponentType } from "react"
import type { CausesWords } from "../../messages/causes-words.js"
import type { ScreenIdProps, ScreenTableColumn } from "../slots.js"
import { countText, Figure, knownText, Message } from "./cause-figures.js"

/** A row of the list: a cause and the process whose head it stands under. */
export interface CauseRow {
  readonly cause: CauseListsGroupData
  readonly process: CauseListsProcessData
}

/** What the columns of a cause row need: the words, the surface's id, the scope and the names. */
export interface CauseColumnsContext {
  readonly t: CausesWords
  readonly Id: ComponentType<ScreenIdProps>
  /** Whether the list spans engines: the column Engines shows then alone. */
  readonly across: boolean
  /** An element's name where the surface read it, else none: the id shows alone. */
  readonly elementName: (cause: CauseListsGroupData) => string | undefined
}

/** The engines that hold a cause: the first, and how many more, all of them in its title. */
function EnginesCell({
  engines,
  t,
}: {
  readonly engines: readonly string[]
  readonly t: CausesWords
}) {
  const [first, ...more] = engines
  return (
    <span title={engines.join(", ")} data-part="cause-engines">
      {more.length === 0 ? first : t("cause.engines", { first, more: formatCount(more.length) })}
    </span>
  )
}

/** When a cause's newest incident was raised: how long ago, the whole instant in its title. */
function Newest({ iso }: { readonly iso: string }) {
  return (
    <span className="tabular-nums" title={formatInstant(iso)} data-part="cause-newest">
      {formatRelativeTime(iso)}
    </span>
  )
}

/** A cause's element: its name where the surface read it, else its id alone, never blank. */
function ElementCell({
  cause,
  context,
}: {
  readonly cause: CauseListsGroupData
  readonly context: CauseColumnsContext
}) {
  const { Id, t, elementName } = context
  const name = elementName(cause)
  const label = t("id.element")
  return name === undefined ? (
    <Id id={cause.elementId} label={label} />
  ) : (
    <Id id={cause.elementId} name={name} label={label} />
  )
}

/**
 * The columns of a cause row, the count last as in every kit table: its element, its type in
 * words, its newest message on one line (the text the list holds in its title, `…` where it may be
 * cut), the engines that hold it (across engines alone), its incidents in the last hour, when its
 * newest was raised and its incidents, each count `≥ n` where the read stopped. A region narrower
 * than 40rem keeps the element, the message and the count.
 */
export function causeColumns(context: CauseColumnsContext): ScreenTableColumn<CauseRow>[] {
  const { t, across } = context
  const engines: ScreenTableColumn<CauseRow>[] = across
    ? [
        {
          key: "engines",
          label: t("column.engines"),
          cell: ({ cause }) => <EnginesCell engines={cause.engines} t={t} />,
          hideBelow: "40rem",
        },
      ]
    : []
  return [
    {
      key: "element",
      label: t("column.element"),
      cell: ({ cause }) => <ElementCell cause={cause} context={context} />,
    },
    {
      key: "type",
      label: t("column.type"),
      cell: ({ cause }) => t("cause.type", { type: cause.type }),
      hideBelow: "40rem",
    },
    {
      key: "cause",
      label: t("column.cause"),
      cell: ({ cause }) => (
        <Message text={cause.message} cut={CauseLists.mayBeCut(cause)} part="cause-message" />
      ),
    },
    ...engines,
    {
      key: "lastHour",
      label: t("column.lastHour"),
      cell: ({ cause }) => (
        <Figure count={cause.lastHour} atLeast={cause.lastHourAtLeast} part="cause-last-hour" />
      ),
      hideBelow: "40rem",
    },
    {
      key: "newest",
      label: t("column.newest"),
      cell: ({ cause }) => <Newest iso={cause.newest.createdAt} />,
      hideBelow: "40rem",
    },
    {
      key: "incidents",
      label: t("column.incidents"),
      cell: ({ cause }) => (
        <Figure count={cause.count} atLeast={cause.countAtLeast} part="cause-count" />
      ),
    },
  ]
}

/**
 * A cause row's accessible name, since a screen reader hears the focused row's name and not its
 * cells' heads: its type at its element in its process, its message as the list holds it, its count
 * and its last hour.
 */
export function causeRowLabel({ cause, process }: CauseRow, context: CauseColumnsContext): string {
  const { t, elementName } = context
  return t("cause.row", {
    type: t("cause.type", { type: cause.type }),
    element: elementName(cause) ?? cause.elementId,
    process: process.name ?? process.bpmnProcessId,
    message: knownText(cause.message, CauseLists.mayBeCut(cause)),
    count: countText(cause.count, cause.countAtLeast),
    lastHour: countText(cause.lastHour, cause.lastHourAtLeast),
  })
}
