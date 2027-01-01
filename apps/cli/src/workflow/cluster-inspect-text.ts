/**
 * Table format of `pulse inspect` on a Camunda 8 cluster (cluster-inspect.ts), built from the
 * helpers of text.ts: the instance, the state as exported, then the sections of Camunda 7's view
 * without the columns only Camunda 7 fills (an element's type, a value's type, a called instance's
 * version), and what the cluster did not read or cut on a line each. A value prints as it is: an
 * object with a `type` is data here, not the typed value of Camunda 7. Pure.
 */

import type { ClusterWait } from "../engine-port/cluster-inspection.js"
import type { ClusterInstanceView } from "./cluster-inspect.js"
import {
  definitionText,
  headerBlock,
  incidentTable,
  nextBlock,
  section,
  type SectionTable,
  stacktraceLines,
  timelineRows,
  waitedText,
  waitPlace,
} from "./text.js"

/** A cluster's searches lag behind it. */
const AS_EXPORTED = "as exported: a new wait or incident may show on a later run only"

/** What a wait of each kind shows beside its element; any other kind its description. */
function detail(wait: ClusterWait): string {
  const parts = {
    userTask: [wait.assignee === undefined ? wait.activityName : `assignee ${wait.assignee}`],
    workerTask: [wait.taskType && `type ${wait.taskType}`, retriesText(wait)],
    asyncContinuation: [retriesText(wait)],
    timer: [wait.dueDate && `due ${wait.dueDate}`],
    message: [wait.eventName, wait.correlationKey && `correlation key ${wait.correlationKey}`],
    signal: [wait.eventName],
  }[wait.kind] ?? [wait.description]
  return parts.filter(Boolean).join(", ")
}

function retriesText({ retries }: ClusterWait): string | undefined {
  return retries === undefined ? undefined : `retries ${retries}`
}

function waitTable(waits: readonly ClusterWait[]): SectionTable {
  return {
    title: "Waiting at:",
    columns: ["ACTIVITY", "KIND", "ID", "DETAIL", "INSTANCE"],
    rows: waits.map((wait) => ({
      ACTIVITY: waitPlace(wait),
      KIND: wait.kind,
      ID: wait.taskId ?? wait.jobId ?? "",
      DETAIL: detail(wait),
      INSTANCE: wait.processInstanceId ?? "",
    })),
    fixed: ["ID"],
  }
}

/** The sections below the incidents: the called instances, the variables and the path. */
function laterTables(view: ClusterInstanceView): SectionTable[] {
  return [
    {
      title: "Called instances:",
      columns: ["ID", "KEY", "STATE", "PARENT"],
      rows: (view.children ?? []).map(({ id, key, state, parentId }) => ({
        ID: id,
        KEY: key,
        STATE: state,
        PARENT: parentId,
      })),
      fixed: ["ID"],
    },
    {
      title: "Variables:",
      columns: ["NAME", "VALUE"],
      rows: Object.entries(view.variables ?? {}).map(([NAME, VALUE]) => ({ NAME, VALUE })),
    },
    {
      title: "Timeline:",
      columns: ["#", "ACTIVITY", "START", "DURATION", "NOTE"],
      rows: timelineRows(view.timeline ?? []),
    },
  ]
}

export function clusterInstanceText(view: ClusterInstanceView, maxWidth: number): string {
  const lines = [
    ...headerBlock([
      ["Process instance", view.id],
      ["State", view.state],
      ["Definition", definitionText(view)],
      ["Business key", view.businessKey],
      ["Started", view.startTime],
      ["Ended", view.endTime],
      ["Parent", view.parentId],
      ["Read", AS_EXPORTED],
      ["Waited", waitedText(view.waited)],
    ]),
    ...section(waitTable(view.waitingAt), maxWidth),
    ...section(incidentTable(view), maxWidth),
    ...stacktraceLines(view),
    ...laterTables(view).flatMap((table) => section(table, maxWidth)),
    "",
    ...headerBlock([
      ["Unread", view.unread.join(", ")],
      ["Truncated", view.truncated?.join("; ")],
    ]),
    ...nextBlock(view.next),
  ]
  return `${lines.join("\n")}\n`
}
