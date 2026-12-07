import { formatClock, namesApart, shortId } from "@miragon/pulse-ui"
import type { IncidentInstance, IncidentRootCause } from "../../view-models.js"
import type { T } from "../../messages/use-t.js"
import { instanceName } from "../lib/write-feedback.js"
import { targetOf } from "./incident-target.js"

// The names of an incident table's rows (`IncidentTable`), which its actions name too (F112).

/**
 * A copy's row opens its root, so it names that one, by its element and its called instance
 * where its root was read; `incidentId` leads it as in `rowLabel`.
 */
function copyRowLabel(t: T, cause: IncidentRootCause | null, time: string, incidentId?: string) {
  const apart = incidentId !== undefined
  if (cause === null) {
    return t(apart ? "procIncTable.rowLabelCopyUnreadApart" : "procIncTable.rowLabelCopyUnread", {
      incident: incidentId,
      time,
    })
  }
  return t(apart ? "procIncTable.rowLabelCopyApart" : "procIncTable.rowLabelCopy", {
    incident: incidentId,
    element: cause.activityName ?? cause.activityId,
    id: shortId(cause.processInstanceId),
    time,
  })
}

/**
 * What a row opens, its accessible name: the incident, by its instance or by its element and its
 * time, since an instance can hold several incidents at one element (a copy's: `copyRowLabel`);
 * `incidentId`, the short id of the incident it opens, leads it where another row reads alike.
 */
function rowLabel(t: T, row: IncidentInstance, byInstance: boolean, incidentId?: string) {
  const time = formatClock(row.incidentTimestamp, { seconds: false })
  if (row.rootIncidentId) return copyRowLabel(t, row.rootCause ?? null, time, incidentId)
  const apart = incidentId !== undefined
  if (byInstance) {
    return t(apart ? "procIncTable.rowLabelInstanceApart" : "procIncTable.rowLabelInstance", {
      incident: incidentId,
      name: instanceName(row.processInstanceId, row.businessKey),
    })
  }
  return t(apart ? "procIncTable.rowLabelElementApart" : "procIncTable.rowLabelElement", {
    incident: incidentId,
    element: row.activityName ?? row.activityId ?? row.id,
    time,
  })
}

/**
 * The name of each row of the table (`rowLabel`): two that read alike (two failed jobs of one
 * multi-instance activity in one instance: by instance always, by element where they failed in
 * one minute) lead with the short id of the incident each opens and copies, so their actions read
 * apart too (#838); the rest keep their names.
 */
export function rowLabels(t: T, incidents: readonly IncidentInstance[], byInstance: boolean) {
  return namesApart(
    incidents,
    (row) => rowLabel(t, row, byInstance),
    (row) => rowLabel(t, row, byInstance, shortId(targetOf(row).incidentId)),
  )
}
