/**
 * The job executor's jobs as the engine answers them (`/job`), read through `JsonView`, so an
 * unusable one fails as `RuntimeError("unexpectedResponse")`, and as the summary a job search
 * lists. A job row names the element it failed at (`failedActivityId`) and no other, so a job that
 * never failed names none, a multi-instance body's on the activity it repeats
 * (`elementOfActivity`).
 * A job outside any process instance (a batch's, the history cleanup's, a timer start event's, a
 * signal start event's an asynchronous throw left) names no instance, version or element, though a
 * start event's row names its version.
 */

import {
  type DefinitionRef,
  ElementId,
  InstanceId,
  type IsoTimestamp,
} from "@miragon/pulse-engine-core"
import { JsonView } from "../json-view.js"
import { elementOfActivity } from "../multi-instance-body.js"
import { compact } from "../util.js"
import { optionalTimestampOf } from "./timestamps.js"

/** A job of the runtime. */
export interface JobRow {
  readonly id: string
  readonly retries: number
  /** None outside any process instance. */
  readonly processInstanceId?: string
  readonly processDefinitionId?: string
  /** The activity it last failed at; none for a job that never failed. */
  readonly failedActivityId?: string
  readonly exceptionMessage?: string
  readonly createTime?: string
}

/**
 * A job as a job search lists it: its id, its retries left, the message of its last failure and
 * when it was created, and where it runs in an instance, its version where the engine lists it and
 * the element it failed at.
 */
export interface JobSummary {
  readonly id: string
  readonly instanceId?: InstanceId
  readonly definition?: DefinitionRef
  readonly elementId?: ElementId
  readonly retriesLeft: number
  readonly message?: string
  readonly createdAt?: IsoTimestamp
}

function jobOf(record: JsonView): JobRow {
  return {
    id: record.requiredString("id"),
    retries: record.requiredNumber("retries"),
    ...compact({
      processInstanceId: record.optionalString("processInstanceId"),
      processDefinitionId: record.optionalString("processDefinitionId"),
      failedActivityId: record.optionalString("failedActivityId"),
      exceptionMessage: record.optionalString("exceptionMessage"),
      createTime: record.optionalString("createTime"),
    }),
  }
}

/** The jobs of a list answer. */
export function jobRowsOf(answer: unknown): JobRow[] {
  return JsonView.listOf(answer, "jobs").map((record) => jobOf(record))
}

/** The versions `rows` run in an instance of, each once. */
export function versionIdsOf(rows: readonly JobRow[]): string[] {
  const ids = rows.flatMap(({ processInstanceId, processDefinitionId }) =>
    processInstanceId === undefined || processDefinitionId === undefined
      ? []
      : [processDefinitionId],
  )
  return [...new Set(ids)]
}

/** Where `row` runs: its instance, its version in `versions`, the element it failed at. */
function placeOf(row: JobRow, versions: ReadonlyMap<string, DefinitionRef>) {
  const { processInstanceId, processDefinitionId, failedActivityId } = row
  if (processInstanceId === undefined) return {}
  return compact({
    instanceId: InstanceId(processInstanceId),
    definition: processDefinitionId === undefined ? undefined : versions.get(processDefinitionId),
    elementId:
      failedActivityId === undefined ? undefined : ElementId(elementOfActivity(failedActivityId)),
  })
}

/** `row` as the summary a search lists, its version read from `versions` by its id. */
export function jobSummaryOf(
  row: JobRow,
  versions: ReadonlyMap<string, DefinitionRef>,
): JobSummary {
  return {
    id: row.id,
    retriesLeft: row.retries,
    ...placeOf(row, versions),
    ...compact({ message: row.exceptionMessage, createdAt: optionalTimestampOf(row.createTime) }),
  }
}
