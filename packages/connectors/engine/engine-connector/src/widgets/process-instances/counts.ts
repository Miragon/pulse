import type { Count, ListFooterMessages, SegmentedControlOption } from "@miragon/pulse-ui"
import type { InstancesCount, ProcessInstancesData } from "../../view-models.js"
import type { T } from "../../messages/use-t.js"
import type { InstanceChip } from "./hand-offs.js"

export const CHIP_ALL: InstanceChip = "all"
export const CHIP_INCIDENTS: InstanceChip = "incidents"
export const CHIP_SUSPENDED: InstanceChip = "suspended"

/** Whether `count` of the page on screen is a lower bound: a Camunda 8 cluster stopped counting. */
export function isLowerBound(data: ProcessInstancesData, count: InstancesCount): boolean {
  return data.atLeast?.includes(count) === true
}

/**
 * A count of the page on screen as a figure: a lower bound (`≥ n`) where a Camunda 8 cluster
 * stopped counting, unread (`—`) where it read none, else exact, as every Camunda 7 count is.
 */
function countOf(data: ProcessInstancesData, count: InstancesCount): Count {
  const value = data[count]
  return value !== null && isLowerBound(data, count) ? { atLeast: value } : value
}

/**
 * Each segment counts what it lists on the page's scope and search, whichever is checked: the
 * payload on screen, never the request. The count with an incident alarms by its icon, never by a
 * coloured number (invariant 6); its label already says why, so a screen reader hears the label
 * and the exact count, as the webview's segment reads ("With incident 54"). A count a Camunda 8
 * cluster stopped at reads as a lower bound, its suspended count (`cluster`), which Pulse does not
 * read, as unknown, its note saying so.
 */
export function instanceScopes(
  t: T,
  data: ProcessInstancesData,
  cluster: boolean,
): SegmentedControlOption<InstanceChip>[] {
  return [
    { value: CHIP_ALL, label: t("processInstances.chipAll"), count: countOf(data, "allCount") },
    {
      value: CHIP_INCIDENTS,
      label: t("processInstances.chipWithIncidents"),
      count: countOf(data, "withIncidentCount"),
      tone: (data.withIncidentCount ?? 0) > 0 ? "danger" : undefined,
    },
    {
      value: CHIP_SUSPENDED,
      label: t("processInstances.chipSuspended"),
      count: data.suspendedCount,
      ...(cluster ? { note: t("processInstances.suspendedUnread") } : {}),
    },
  ]
}

/**
 * The footer's "Showing X of Y" where Y is a lower bound, in the kit's own words: "Showing 50 of
 * ≥ 10,000 instances".
 */
export function atLeastShowing(
  showing: ListFooterMessages["showing"],
): ListFooterMessages["showing"] {
  return ({ total, ...rest }) => showing({ ...rest, total: `≥\u00a0${total}` })
}
