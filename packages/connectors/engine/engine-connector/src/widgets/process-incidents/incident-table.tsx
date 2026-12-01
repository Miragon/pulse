import { Fragment } from "react"
import {
  Button,
  formatClock,
  formatInstant,
  LogText,
  NamedId,
  shortId,
  StateLabel,
  Td,
} from "@miragon/pulse-ui"
import {
  FIT_CONTINUES_ROW,
  HandOffButton,
  ListRow,
  ListTable,
  type ListTableColumn,
  OpenInCockpitLink,
} from "@miragon/pulse-widget-shell/widgets"

import type { IncidentInstance, IncidentRootCause } from "../../view-models.js"
import { useHandOff, useHandOffsShown, type HandOff } from "../lib/hand-off.js"
import { useT, type T } from "../../messages/use-t.js"
import type { IncidentRecoveryState } from "./use-incident-recovery.js"
import { InstanceLabel, NARROW_SUBJECT_FLOOR } from "../lib/identity.js"
import { incidentTypeWords } from "../lib/incident-type.js"
import { DoneMark } from "../lib/done-mark.js"
import { MoreActions } from "../lib/more-actions.js"
import { WriteError } from "../lib/write-error.js"
import { instanceName } from "../lib/write-feedback.js"
import { CalledInstanceLink } from "../lib/called-instance-link.js"

/** What a row opens: its incident (a copy's root, `targetOf`) and the element the crumb names. */
export interface IncidentTarget {
  incidentId: string
  /** The element of the incident the row opens, by its name (else its id); null where unknown. */
  label: string | null
}

/**
 * The incident a row leads to: a copy of a called instance's incident (a call activity's) leads on
 * to the root incident it stands for (`rootIncidentId`, c7-core's `rootIdOfCopy` on the server,
 * whether or not its root was read), never to itself, so the copy is no incident of its own on
 * screen; any other incident is its own. Its label is that incident's element.
 */
function targetOf(incident: IncidentInstance): IncidentTarget {
  const rootId = incident.rootIncidentId ?? null
  if (rootId === null) return { incidentId: incident.id, label: incident.activityName }
  const cause = incident.rootCause ?? null
  return { incidentId: rootId, label: cause ? (cause.activityName ?? cause.activityId) : null }
}

/** A row's click: its incident (`targetOf`); nothing once done, or where no view reads it. */
function openOf(
  incident: IncidentInstance,
  done: boolean,
  open: ((target: IncidentTarget) => void) | undefined,
): (() => void) | undefined {
  return done || open === undefined ? undefined : () => open(targetOf(incident))
}

/** A done row's words: resolved where its remedy resolved it, else retried. */
const doneWords = (t: T, incident: IncidentInstance) =>
  incident.recovery?.action === "resolve" ? t("procIncTable.resolved") : t("procIncTable.retried")

/**
 * Its message is engine text, quoted. It names the incident the row opens: a copy's root, in the
 * called instance where that was read.
 */
function draftIncidentTicketHandOff(
  incident: IncidentInstance,
  engine: string | undefined,
): HandOff {
  return {
    intent: "askAi.incident.draftTicket",
    ids: { engine, incidentId: targetOf(incident).incidentId },
    facts: {
      incidentType: incident.incidentType,
      processInstanceId: incident.rootCause?.processInstanceId ?? incident.processInstanceId,
    },
    untrusted: [
      { label: "incidentMessage", text: incident.incidentMessage ?? incident.rootCause?.message },
    ],
  }
}

/** A row's remedy, named by its row: the action's own words first, then the incident (F112). */
function RecoveryButton({
  incident,
  recovery,
  row,
}: {
  incident: IncidentInstance
  recovery: IncidentRecoveryState
  row: string
}) {
  const t = useT()
  const action = recovery.actionFor(incident)
  if (!action) return null
  const words = action === "retry" ? t("procIncTable.retry") : t("procIncTable.resolve")
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={recovery.isPending(incident)}
      title={action === "retry" ? t("procIncTable.retryHint") : undefined}
      aria-label={t("rowAction.of", { action: words, row })}
      onClick={() => recovery.act(incident)}
    >
      {words}
    </Button>
  )
}

/**
 * Where an incident sits, by its element's name (the id where it has none); never blank. Whole in
 * its fitted column, down to 8rem in a phone-width chat, as an instance is.
 */
function IncidentElement({ incident }: { incident: IncidentInstance }) {
  return incident.activityId ? (
    <NamedId
      name={incident.activityName}
      id={incident.activityId}
      className={NARROW_SUBJECT_FLOOR}
    />
  ) : (
    <span className="text-muted-foreground">{"—"}</span>
  )
}

/** Where a copy's failure is: its root incident's element and its called instance's short id. */
function CauseLink({ cause }: { cause: IncidentRootCause }) {
  const t = useT()
  const activity = cause.activityName ?? cause.activityId
  return (
    <CalledInstanceLink instanceId={cause.processInstanceId}>
      {t("procIncTable.inCalledInstance", { activity, id: shortId(cause.processInstanceId) })}
    </CalledInstanceLink>
  )
}

/**
 * The incident's type as its state label and its message on one line, never a pill stacked above
 * it or a message wrapped into a tall row: the message is pulse-ui's `LogText` line, cut with an
 * ellipsis, its whole text in its title, on a disclosure where it is cut and on the incident's
 * page, and keeps 10rem, so a narrow table scrolls inside its region instead of squeezing it.
 * Under 28rem the type shows its icon alone, its word read out and in its title. A copy of a
 * called instance's incident has no message of its own: its root's shows, followed by where that
 * one is; an unread root leaves the "—".
 */
function IncidentMessage({ incident }: { incident: IncidentInstance }) {
  const t = useT()
  const cause = incident.incidentMessage ? null : (incident.rootCause ?? null)
  const message = incident.incidentMessage ?? cause?.message ?? null
  return (
    <div className="flex min-w-0 items-center gap-3 @max-md:gap-1.5">
      <StateLabel state="incident" iconOnlyBelow="md" className="shrink-0">
        {incidentTypeWords(incident.incidentType, t)}
      </StateLabel>
      <div data-incident-message="" className="flex min-w-0 items-center gap-2">
        <LogText kind="message" text={message} line className="min-w-0" />
        {cause && <CauseLink cause={cause} />}
      </div>
    </div>
  )
}

/** A row's time: the clock without seconds (its day on another day), the whole instant in its title. */
function IncidentTime({ timestamp }: { timestamp: string }) {
  return <span title={formatInstant(timestamp)}>{formatClock(timestamp, { seconds: false })}</span>
}

/**
 * What a row opens, its accessible name: the incident, by its instance or by its element and its
 * time, since an instance can hold several incidents at one element; a copy's row opens its root,
 * so it names that one, by its element and its called instance where its root was read.
 */
function rowLabel(t: T, incident: IncidentInstance, byInstance: boolean) {
  const time = formatClock(incident.incidentTimestamp, { seconds: false })
  if (incident.rootIncidentId) {
    const cause = incident.rootCause ?? null
    return cause
      ? t("procIncTable.rowLabelCopy", {
          element: cause.activityName ?? cause.activityId,
          id: shortId(cause.processInstanceId),
          time,
        })
      : t("procIncTable.rowLabelCopyUnread", { time })
  }
  return byInstance
    ? t("procIncTable.rowLabelInstance", {
        name: instanceName(incident.processInstanceId, incident.businessKey),
      })
    : t("procIncTable.rowLabelElement", {
        element: incident.activityName ?? incident.activityId ?? incident.id,
        time,
      })
}

/**
 * A row's further actions at its end, each named by its row, the action's own words first (F112):
 * its remedy, then, while one of its entries shows (`menu`), the menu with the instance in its
 * engine's own web app and the ticket's hand-off. xs, so the row keeps the row height (28 px).
 */
function IncidentRowActions({
  incident,
  recovery,
  row,
  menu,
}: {
  incident: IncidentInstance
  recovery: IncidentRecoveryState
  row: string
  menu: { engine?: string; vendor?: string } | null
}) {
  const t = useT()
  const { ask } = useHandOff()
  const instanceUrl = incident.cockpitInstanceUrl
  return (
    <div className="inline-flex items-center justify-end gap-1">
      <RecoveryButton incident={incident} recovery={recovery} row={row} />
      {menu && (
        <MoreActions label={t("rowAction.of", { action: t("rowAction.more"), row })}>
          {instanceUrl && (
            <OpenInCockpitLink url={instanceUrl} vendor={menu.vendor} variant="menuitem" />
          )}
          <HandOffButton
            action="draftTicket"
            variant="menuitem"
            prompt={ask(draftIncidentTicketHandOff(incident, menu.engine))}
          />
        </MoreActions>
      )}
    </div>
  )
}

/**
 * The incidents of an activity (by instance) or of an instance (by element), one line each: a row
 * opens its incident (a copy its root, `targetOf`) on a click or Enter and copies that incident's id
 * on Ctrl or Cmd with C (one row convention, as the webview's lists), its write and its menu at the
 * row's end open nothing, and a row whose incident is done opens nothing either.
 */
export function IncidentTable({
  incidents,
  recovery,
  onAnalyze,
  subject = "instance",
  engine,
  vendor,
}: {
  incidents: IncidentInstance[]
  recovery: IncidentRecoveryState
  /** Opens a row's incident; without it a row opens nothing (no view reads the engine's incident). */
  onAnalyze?: (target: IncidentTarget) => void
  /** The first column: each row's instance (an activity's incidents) or its element (an instance's). */
  subject?: "instance" | "element"
  engine?: string
  vendor?: string
}) {
  const t = useT()
  const handOffs = useHandOffsShown()
  const byInstance = subject === "instance"
  // The row itself opens its incident: a column of actions only while a row shows one (a write,
  // its result, the menu).
  const actions =
    handOffs ||
    incidents.some(
      (incident) =>
        recovery.isDone(incident) ||
        recovery.actionFor(incident) !== null ||
        !!incident.cockpitInstanceUrl,
    )

  // Each row is one line at the row height: the subject, the time and the actions fit their
  // content, the message takes the rest (#322 U2: the summary row above names first and latest).
  const columns: ListTableColumn[] = [
    {
      label: byInstance ? t("procIncTable.columnInstance") : t("procIncTable.columnActivity"),
      fit: true,
    },
    { label: t("procIncTable.columnErrorMessage") },
    {
      label: t("procIncTable.columnTime"),
      align: "right" as const,
      hideBelow: "md" as const,
      fit: true,
    },
    // Pinned from 40rem up only: in a narrower region a pinned column would cover the message, so
    // the actions scroll with the row and the message keeps its 10rem in view. Right-aligned, its
    // head over its buttons, as every table's row actions.
    ...(actions
      ? [
          {
            label: t("procIncTable.columnActions"),
            align: "right" as const,
            sticky: "sm" as const,
            fit: true,
          },
        ]
      : []),
  ]

  // The table on the surface it lies on, its head the kit's (`Th` paints `--table-surface`): the
  // card in an instance's tab, the ground of an activity's group (`PagedIncidentTable`).
  return (
    <ListTable
      ariaLabel={byInstance ? t("procIncTable.tableLabel") : t("procIncTable.tableLabelInstance")}
      columns={columns}
    >
      {/* Inline, the table shows the incidents that fit (its own fit, or the
          paged wrapper's) and says how many there are. */}
      {incidents.map((incident) => {
        const done = recovery.isDone(incident)
        const error = recovery.errorOf(incident)
        const instanceUrl = incident.cockpitInstanceUrl
        return (
          <Fragment key={incident.id}>
            <ListRow
              label={rowLabel(t, incident, byInstance)}
              onOpen={openOf(incident, done, onAnalyze)}
              copy={targetOf(incident).incidentId}
            >
              <Td>
                {byInstance ? (
                  // One instance label (#322 U13): its business key, the UUID a copyable chip.
                  <InstanceLabel
                    id={incident.processInstanceId}
                    businessKey={incident.businessKey}
                  />
                ) : (
                  <IncidentElement incident={incident} />
                )}
              </Td>
              <Td>
                <IncidentMessage incident={incident} />
              </Td>
              <Td align="right" className="text-muted-foreground text-small tabular-nums">
                <IncidentTime timestamp={incident.incidentTimestamp} />
              </Td>
              {actions && (
                <Td align="right">
                  {done ? (
                    // Done in words, never a dimmed row that reads as disabled (#322 U11).
                    <DoneMark>{doneWords(t, incident)}</DoneMark>
                  ) : (
                    <IncidentRowActions
                      incident={incident}
                      recovery={recovery}
                      row={rowLabel(t, incident, byInstance)}
                      menu={instanceUrl || handOffs ? { engine, vendor } : null}
                    />
                  )}
                </Td>
              )}
            </ListRow>
            {/* The error line belongs to its incident: one item in the fit. */}
            {error && (
              <tr {...FIT_CONTINUES_ROW}>
                <td colSpan={columns.length} className="border-border px-cell py-cell border-b">
                  <WriteError error={error} said={recovery.errorSaid(incident)} />
                </td>
              </tr>
            )}
          </Fragment>
        )
      })}
    </ListTable>
  )
}
