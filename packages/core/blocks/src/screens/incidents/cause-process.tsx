import { Button } from "@miragon/pulse-ui"
import {
  CauseScope,
  type CauseFilterData,
  type CauseListsData,
  type CauseListsProcessData,
} from "@miragon/pulse-screens"
import type { ComponentType, MouseEvent } from "react"
import type { CausesWords } from "../../messages/causes-words.js"
import { IncidentCount } from "../incident-count.js"
import { isBrowsers } from "../process/call-button.js"
import type { ScreenIdProps } from "../slots.js"
import { countText } from "./cause-figures.js"
import type { InboxSlots } from "./inbox-slots.js"

/** What a process's head and foot need: the list, its filter, the words and the surface. */
export interface CauseProcessContext {
  readonly causes: CauseListsData
  readonly filter: CauseFilterData
  readonly t: CausesWords
  readonly slots: Pick<InboxSlots, "Id" | "onProcess" | "processLinkOf">
  /** Reads the incidents raised before the oldest one the stopped reads held. */
  readonly onOlder: (before: string) => void
}

/** A process's key and its name where the engine lists one, through the surface's id. */
function ProcessId({
  process,
  Id,
  label,
}: {
  readonly process: CauseListsProcessData
  readonly Id: ComponentType<ScreenIdProps>
  readonly label: string
}) {
  const { bpmnProcessId, name } = process
  return name === undefined ? (
    <Id id={bpmnProcessId} label={label} />
  ) : (
    <Id id={bpmnProcessId} name={name} label={label} />
  )
}

/**
 * A process's head, a row that opens nothing: its name and key, its tenant where it has one, its
 * open root incidents (the kit's alarm icon and words, `≥ n` where the engine stopped counting or
 * its list lags behind the read) and, where there are, its incidents in the last hour (a bound of
 * none, `≥ 0`, says nothing, so it shows none).
 */
export function ProcessHead({
  process,
  context,
}: {
  readonly process: CauseListsProcessData
  readonly context: CauseProcessContext
}) {
  const { t, slots } = context
  const incidents = countText(process.incidents, process.incidentsAtLeast)
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2" data-part="cause-process">
      <ProcessId process={process} Id={slots.Id} label={t("id.process")} />
      {process.tenantId !== undefined && (
        <span>
          {" · "}
          {t("head.tenant", { tenant: process.tenantId })}
        </span>
      )}
      <span className="inline-flex items-baseline gap-1.5">
        {" · "}
        <IncidentCount
          count={process.incidents}
          atLeast={process.incidentsAtLeast}
          part="cause-process-incidents"
          alarm={t("alarm")}
        />{" "}
        {t("head.incidents", { count: incidents })}
      </span>
      {process.lastHour > 0 && (
        <span>
          {" · "}
          {t("head.lastHour", { count: countText(process.lastHour, process.lastHourAtLeast) })}
        </span>
      )}
    </span>
  )
}

/** Whether an engine of the process stopped its read: the read then may hold a part of it. */
function stoppedOn(process: CauseListsProcessData, causes: CauseListsData): boolean {
  return causes.engines.some(
    ({ engine, read }) => read !== null && !read.complete && process.engines.includes(engine),
  )
}

/**
 * Whether a process's head may count more than the read held of it: it counts more, or it is a
 * lower bound no smaller than the read (a cluster's list that lags behind its read raises the head
 * to the read, and more may follow it).
 */
function countsPastRead({ incidents, incidentsAtLeast, read }: CauseListsProcessData): boolean {
  return incidents > read || (incidentsAtLeast === true && incidents >= read)
}

/**
 * What the foot says of a process's read, where an engine of it stopped and its head may count more
 * than the read held (never in a view narrowed past process and tenant, whose heads count the read
 * itself): the newest it grouped, or that its incidents are older than those read.
 */
function readSentence(process: CauseListsProcessData, context: CauseProcessContext) {
  const { causes, filter, t } = context
  if (CauseScope.narrowsPastProcess(filter) || !countsPastRead(process)) return undefined
  if (!stoppedOn(process, causes)) return undefined
  if (process.read === 0) return t("foot.olderThanRead")
  const count = countText(process.read, false)
  return t(CauseScope.namesProcess(filter) ? "foot.newest" : "foot.newestOfProcess", { count })
}

/**
 * Opens the process alone, as a link where the surface has addresses (Ctrl or Cmd, Shift, Alt and
 * the middle button the browser's).
 */
function ShowProcess({
  process,
  context,
}: {
  readonly process: CauseListsProcessData
  readonly context: CauseProcessContext
}) {
  const { t, slots } = context
  const href = slots.processLinkOf?.(process)
  if (href === undefined) {
    return (
      <Button
        type="button"
        variant="link"
        size="xs"
        data-part="show-process"
        onClick={(event) => {
          slots.onProcess(process, { toSide: event.ctrlKey || event.metaKey })
        }}
      >
        {t("foot.showProcess")}
      </Button>
    )
  }
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isBrowsers(event)) return
    event.preventDefault()
    slots.onProcess(process, { toSide: false })
  }
  return (
    <Button asChild variant="link" size="xs" data-part="show-process">
      <a href={href} onClick={open}>
        {t("foot.showProcess")}
      </a>
    </Button>
  )
}

/**
 * Reads the incidents raised before the oldest one the stopped reads held, in a view of one process
 * or one narrowed past it; nothing where no read names where older ones start.
 */
export function ShowOlder({ context }: { readonly context: CauseProcessContext }) {
  const { causes, t, onOlder } = context
  const before = causes.olderBefore
  if (before === null) return null
  return (
    <Button
      type="button"
      variant="link"
      size="xs"
      data-part="show-older"
      onClick={() => {
        onOlder(before)
      }}
    >
      {t("foot.showOlder")}
    </Button>
  )
}

/**
 * A process's foot after its causes, a row that opens nothing, where it has something to say: how
 * many more causes it holds than it shows, and that only its newest incidents are grouped where an
 * engine's read stopped, both in one foot where both apply, with the one way on: the process alone,
 * or in a view of one process the incidents raised before the oldest read.
 */
export function processFoot(process: CauseListsProcessData, context: CauseProcessContext) {
  const { t, filter } = context
  const more =
    process.moreCauses > 0
      ? t("foot.more", { count: countText(process.moreCauses, process.moreCausesAtLeast) })
      : undefined
  const read = readSentence(process, context)
  if (more === undefined && read === undefined) return undefined
  const ofOne = CauseScope.namesProcess(filter)
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2" data-part="cause-foot">
      {[more, read].filter((sentence) => sentence !== undefined).join(" ")}{" "}
      {!ofOne && <ShowProcess process={process} context={context} />}
      {ofOne && read !== undefined && <ShowOlder context={context} />}
    </span>
  )
}
