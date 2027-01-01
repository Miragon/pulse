/**
 * An instance of a Camunda 8 cluster as the cluster's port gives it
 * (src/engine-port/cluster-inspection.ts), for the unit tests of `pulse inspect` on a cluster: an
 * order that waits for its payment and in the label it called, with an incident there; each test
 * changes what it reads. And a cluster of plain instances that call each other, answered by the
 * filters of the instance search, for the selection and the waits through `run()`.
 */

import type {
  ClusterInspectAsk,
  ClusterInspected,
  ClusterInstanceData,
} from "../../src/engine-port/cluster-inspection.js"
import type { ClusterPort } from "../../src/engine-port/cluster-port.js"
import { clusterWorld } from "./c8-cluster-world.js"
import type { EngineAnswer } from "./c8-loopback.js"
import { clusterPortOf } from "./cluster-status.js"

export const ORDER = "2251799813685367"
export const LABEL = "2251799813685373"

export const ORDER_INSTANCE: ClusterInstanceData = {
  id: ORDER,
  businessKey: "ORD-1001",
  definition: { key: "pulse-order", version: 2, name: "Order fulfillment", id: "2251799813685326" },
  state: "ACTIVE",
  startTime: "2026-12-15T22:29:29.731Z",
  waitingAt: [
    {
      kind: "message",
      activityId: "Event_Paid",
      activityType: null,
      eventName: "payment-received",
      correlationKey: "ORD-1001",
    },
    {
      kind: "workerTask",
      processInstanceId: LABEL,
      activityId: "Activity_RenderLabel",
      activityType: null,
      jobId: "2251799813685378",
      taskType: "render-label",
      retries: 0,
    },
  ],
  incidents: [
    {
      id: "2251799813685382",
      type: "JOB_NO_RETRIES",
      activityId: "Activity_RenderLabel",
      processInstanceId: LABEL,
      message: "java.lang.IllegalStateException: the worker failed",
      rootCause: "ConnectException: unreachable",
      since: "2026-12-15T22:29:30.205Z",
    },
  ],
  children: [{ id: LABEL, parentId: ORDER, key: "pulse-label", state: "ACTIVE" }],
  variables: { orderId: "ORD-1001", total: 9007199254740993n },
  unread: ["waitingAt.activityType", "children.version"],
}

/** `ORDER_INSTANCE` once it ended: it waits nowhere and has no called instances. */
export const ENDED_INSTANCE: ClusterInstanceData = {
  id: ORDER,
  definition: ORDER_INSTANCE.definition,
  state: "COMPLETED",
  startTime: "2026-12-15T22:29:29.731Z",
  endTime: "2026-12-15T22:31:00.000Z",
  durationMs: 90_269,
  waitingAt: [],
  incidents: [],
  unread: ["timeline.activityType"],
}

/** A cluster's port that gives `inspected` and records what each inspection asked. */
export function inspectPortOf(
  inspected: ClusterInspected = { kind: "inspected", instance: ORDER_INSTANCE },
) {
  const asked: ClusterInspectAsk[] = []
  const { port: status } = clusterPortOf()
  const port: ClusterPort = {
    ...status,
    isInstanceKey: (id) => /^\d+$/.test(id),
    inspect: (ask) => {
      asked.push(ask)
      return Promise.resolve(inspected)
    },
    inspectRequests: (ask) => {
      asked.push(ask)
      return Promise.resolve([status.versionRequest])
    },
  }
  return { port, asked }
}

/** An instance of the selection's cluster: its key, what called it and what it carries. */
export interface PlainInstance {
  readonly key: string
  readonly process?: string
  readonly businessId?: string
  readonly parent?: string
  /** Seconds after the first start; also when it ended, one second later, with `ended`. */
  readonly at: number
  readonly ended?: true
  /** The ids of the elements it entered. */
  readonly entered?: readonly string[]
  readonly incident?: true
}

const timeOf = (seconds: number) => new Date(Date.UTC(2026, 11, 1, 8, 0, seconds)).toISOString()

function answered(instance: PlainInstance) {
  return {
    processDefinitionId: instance.process ?? "pulse-order",
    processDefinitionName: null,
    processDefinitionVersion: 1,
    processDefinitionVersionTag: null,
    startDate: timeOf(instance.at),
    endDate: instance.ended === true ? timeOf(instance.at + 1) : null,
    state: instance.ended === true ? "COMPLETED" : "ACTIVE",
    hasIncident: instance.incident === true,
    tenantId: "<default>",
    processInstanceKey: instance.key,
    processDefinitionKey: "2251799813685326",
    parentProcessInstanceKey: instance.parent ?? null,
    parentElementInstanceKey: null,
    rootProcessInstanceKey: null,
    tags: [],
    businessId: instance.businessId ?? null,
  }
}

type AskedKeys = string | { readonly $in: readonly string[] }

interface InstanceSearch {
  readonly filter?: {
    readonly businessId?: string
    readonly processDefinitionId?: string
    readonly processInstanceKey?: AskedKeys
    readonly parentProcessInstanceKey?: AskedKeys
    readonly elementId?: string
    readonly endDate?: { readonly $exists: boolean }
  }
  readonly page?: { readonly limit?: number }
}

/** Whether a filter by one key or several, or none, takes `key`. */
const asksFor = (asked: AskedKeys | undefined, key = "") =>
  asked === undefined || (typeof asked === "string" ? [asked] : asked.$in).includes(key)

/** Whether `instance` matches the filter of a search, as a cluster matches it. */
function matches(instance: PlainInstance, filter: NonNullable<InstanceSearch["filter"]>): boolean {
  const { endDate, elementId } = filter
  return (
    asksFor(filter.processInstanceKey, instance.key) &&
    asksFor(filter.parentProcessInstanceKey, instance.parent) &&
    asksFor(filter.businessId, instance.businessId) &&
    asksFor(filter.processDefinitionId, instance.process ?? "pulse-order") &&
    (elementId === undefined || instance.entered?.includes(elementId) === true) &&
    (endDate === undefined || endDate.$exists === (instance.ended === true))
  )
}

/** A cluster holding `instances` alone, the newest first; its other searches find nothing. */
export function instancesWorld(instances: readonly PlainInstance[]): EngineAnswer {
  return (request) => {
    const byKey = instances.find(({ key }) => request.target === `/v2/process-instances/${key}`)
    if (byKey !== undefined) return { body: answered(byKey) }
    if (!request.target.endsWith("/search")) return clusterWorld(request)
    const searched = request.target === "/v2/process-instances/search" ? instances : []
    const { filter = {}, page } = JSON.parse(request.body ?? "{}") as InstanceSearch
    const found = searched
      .filter((instance) => matches(instance, filter))
      .sort((left, right) => right.at - left.at)
    const items = found.slice(0, page?.limit).map(answered)
    const last = items.at(-1)
    const endCursor = last === undefined ? null : last.processInstanceKey
    const totals = { totalItems: found.length, hasMoreTotalItems: false }
    return { body: { items, page: { ...totals, startCursor: endCursor, endCursor } } }
  }
}
