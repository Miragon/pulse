import {
  CauseLists,
  type CauseCountData,
  type CauseEngineData,
  type CauseListsData,
  type CauseListsGroupData,
  type CauseListsProcessData,
} from "@miragon/pulse-screens"
import { formatCount } from "@miragon/pulse-ui"
import { useCausesWords, type CausesWords } from "../../messages/causes-words.js"
import { IncidentCount } from "../incident-count.js"
import { Figure, knownText, StillReading, Uncounted, UnknownEngines } from "./cause-figures.js"
import type { CauseIncidentRow } from "./inbox-slots.js"

/**
 * The incidents at a cause's element of its type, summed over the engines read (the contract's
 * count on each, by the engine's name): a lower bound where an engine stopped counting, unknown
 * where one read could not count or no engine was read, never a sum that passes over an engine as
 * 0. An engine not read at all counts nothing here; the head says on how many engines it counted.
 */
export function summedAtElement(
  engines: readonly CauseEngineData[],
  counts: ReadonlyMap<string, CauseCountData | null>,
): CauseCountData | null {
  const known = engines
    .filter(({ read }) => read !== null)
    .map(({ engine }) => counts.get(engine) ?? null)
  const counted = known.filter((count) => count !== null)
  if (counted.length === 0 || counted.length < known.length) return null
  return {
    count: counted.reduce((sum, { count }) => sum + count, 0),
    ...(counted.some(({ atLeast }) => atLeast === true) ? { atLeast: true as const } : {}),
  }
}

/** A process the cause lies in: its name and key where it has a name, its tenant where it has one. */
function processWords(process: CauseListsProcessData, t: CausesWords): string {
  const { bpmnProcessId: key, name, tenantId: tenant } = process
  const named = name === undefined ? key : t("incidents.process", { name, key })
  return tenant === undefined ? named : t("incidents.processInTenant", { process: named, tenant })
}

/** The cause's newest group: the one whose newest incident was raised last. */
function newestOf(groups: readonly CauseListsGroupData[]): CauseListsGroupData | undefined {
  const raised = (group: CauseListsGroupData) => Date.parse(group.newest.createdAt)
  return [...groups].sort((left, right) => raised(right) - raised(left))[0]
}

/**
 * The newest message as far as it is known: whole from its row where the rows hold that incident,
 * else as the list holds it, marked `…` where the list may have cut it.
 */
function newestMessage(group: CauseListsGroupData, rows: readonly CauseIncidentRow[]): string {
  const { engine, incidentId } = group.newest
  const row = rows.find((read) => read.engine === engine && read.incident.id === incidentId)
  return row?.incident.message ?? knownText(group.message, CauseLists.mayBeCut(group))
}

/**
 * Whether a root cause says more than its message: the message, each run of white space one space,
 * does not start with it (its closing `…` left out), so a long message's first line is no root
 * cause of its own.
 */
function saysMore(rootCause: string, message: string): boolean {
  return !message.replace(/\s+/g, " ").trim().startsWith(rootCause.replace(/…$/, ""))
}

/** Every engine in view: those the list holds, read or not, and those still reading. */
const inViewOf = (causes: CauseListsData, reading: readonly string[]): number =>
  new Set([...causes.engines.map(({ engine }) => engine), ...reading]).size

/**
 * The counts of a cause: at its element of its type over every version (the alarm icon and words
 * above 0, `≥ n` where an engine stopped counting, the kit's dash where one could not), with its
 * message among the incidents read (`≥ n` where a read stopped) and in the last hour; then, where
 * an engine in view was not read or is still reading, on how many engines they were counted, and
 * the engines still reading in a quiet line.
 */
function CauseCounts({
  causes,
  atElement,
  reading,
  t,
}: {
  readonly causes: CauseListsData
  readonly atElement: CauseCountData | null
  readonly reading: readonly string[]
  readonly t: CausesWords
}) {
  const { totals } = causes
  const engines = inViewOf(causes, reading)
  return (
    <>
      <Counts causes={causes} atElement={atElement} t={t} />
      {totals.engines < engines && (
        <p data-part="cause-engines-read">
          {t("incidents.onEngines", {
            read: formatCount(totals.engines),
            engines: formatCount(engines),
          })}
        </p>
      )}
      <StillReading reading={reading} t={t} />
    </>
  )
}

/** The three counts of a cause in one line. */
function Counts({
  causes: { totals },
  atElement,
  t,
}: {
  readonly causes: CauseListsData
  readonly atElement: CauseCountData | null
  readonly t: CausesWords
}) {
  return (
    <p className="inline-flex flex-wrap items-baseline gap-x-2" data-part="cause-counts">
      <span className="inline-flex items-baseline gap-1.5">
        {atElement === null ? (
          <Uncounted why={t("incidents.uncounted")} part="cause-at-element" />
        ) : (
          <IncidentCount
            count={atElement.count}
            atLeast={atElement.atLeast}
            part="cause-at-element"
            alarm={t("alarm")}
          />
        )}{" "}
        {t("incidents.atElement")}
      </span>
      <span className="inline-flex items-baseline gap-1.5">
        {" · "}
        <Figure
          count={totals.incidents}
          atLeast={totals.incidentsAtLeast}
          part="cause-matches"
        />{" "}
        {t("incidents.withMessage")}
      </span>
      <span className="inline-flex items-baseline gap-1.5">
        {" · "}
        <Figure
          count={totals.lastHour}
          atLeast={totals.lastHourAtLeast}
          part="cause-last-hour"
        />{" "}
        {t("incidents.lastHour")}
      </span>
    </p>
  )
}

export interface CauseHeadProps {
  /** The engines' cause lists at the cause merged: its groups are the cause in each process. */
  readonly causes: CauseListsData
  /** The incidents at its element of its type, summed (`summedAtElement`); null where unknown. */
  readonly atElement: CauseCountData | null
  /** The cause's incidents read so far: the newest message whole where they hold its incident. */
  readonly rows: readonly CauseIncidentRow[]
  /** The element's name where the surface read it; without one its id shows. */
  readonly elementName?: string | undefined
  /** The engines whose answer is still out: in view, but counted on none yet. */
  readonly reading?: readonly string[] | undefined
}

/**
 * A cause's head: its type in words at its element, in the processes it lies in, its newest
 * message (whole where the rows hold its incident, else as the list holds it, `…` where it may be
 * cut) and the line its root cause stands on where engine-core's `RootCauses` names one the
 * message does not start with, then its counts (on how many engines, where one in view was not
 * read or is still reading), the engines still reading, and each cluster that lists no process to
 * Pulse.
 */
export function CauseHead({ causes, atElement, rows, elementName, reading = [] }: CauseHeadProps) {
  const t = useCausesWords()
  const newest = newestOf(causes.groups)
  return (
    <div className="flex flex-col gap-1" data-part="cause-head">
      {newest !== undefined && (
        <CauseLines
          causes={causes}
          newest={newest}
          message={newestMessage(newest, rows)}
          elementName={elementName}
          t={t}
        />
      )}
      <CauseCounts causes={causes} atElement={atElement} reading={reading} t={t} />
      <UnknownEngines causes={causes} t={t} />
    </div>
  )
}

/** What a cause is: its type at its element in its processes, its newest message, its root cause. */
function CauseLines({
  causes,
  newest,
  message,
  elementName,
  t,
}: {
  readonly causes: CauseListsData
  readonly newest: CauseListsGroupData
  readonly message: string
  readonly elementName: string | undefined
  readonly t: CausesWords
}) {
  const { rootCause } = newest
  return (
    <>
      <p className="font-semibold">
        {t("incidents.head", {
          type: t("cause.type", { type: newest.type }),
          element: elementName ?? newest.elementId,
          processes: causes.processes.map((process) => processWords(process, t)).join("; "),
        })}
      </p>
      <p className="wrap-anywhere" data-part="cause-newest-message">
        {message}
      </p>
      {rootCause !== undefined && saysMore(rootCause, message) && (
        <p className="wrap-anywhere" data-part="cause-root-cause">
          {t("incidents.rootCause", { cause: rootCause })}
        </p>
      )}
    </>
  )
}
