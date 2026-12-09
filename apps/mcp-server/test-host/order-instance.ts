/**
 * The stub engine's instance the cockpit's forms write (form-writes.spec.ts, #605): `pi-order-7` of
 * the invoice's version 3 waits at `approveInvoice` with its open task `task-order-7`, the diagram's
 * user task without a form, and holds the variable `orderId`, a Long. Its variable's write, its
 * task's completion and its cancel (destructive-writes.spec.ts) are answered with a 204 and recorded
 * as the engine got them, the bytes and not the JSON they parse to, which would round a Long beyond
 * 2^53 (`GET /__control/writes`); the instance stays as it was, so each scenario finds it so.
 */

export const ORDER_INSTANCE = "pi-order-7"
export const ORDER_TASK = "task-order-7"

interface Reply {
  status: number
  body: unknown
}

/** A write the engine got: its method, its path and its body as sent. */
export interface RecordedWrite {
  method: string
  path: string
  body: string
}

const INSTANCE = `/engine-rest/process-instance/${ORDER_INSTANCE}`

function orderInstance(definitionId: string) {
  return { id: ORDER_INSTANCE, definitionId, businessKey: "ORD-7", suspended: false, ended: false }
}

function orderTask(definitionId: string) {
  return {
    id: ORDER_TASK,
    name: "Approve order",
    assignee: "demo",
    created: "2026-10-10T08:00:00.000+0000",
    due: null,
    priority: 50,
    processDefinitionId: definitionId,
    processInstanceId: ORDER_INSTANCE,
    taskDefinitionKey: "approveInvoice",
    description: null,
    delegationState: null,
    owner: null,
  }
}

const ACTIVITY_TREE = {
  id: ORDER_INSTANCE,
  activityId: "invoice",
  activityName: "Invoice Receipt",
  activityType: "processDefinition",
  childActivityInstances: [
    {
      id: "approveInvoice:ai-7",
      activityId: "approveInvoice",
      activityName: "Approve Invoice",
      activityType: "userTask",
      childActivityInstances: [],
      childTransitionInstances: [],
    },
  ],
  childTransitionInstances: [],
}

/** The reads of the instance and its task, or null for a request that is not theirs. */
function read(url: URL, definitionId: string): Reply | null {
  const { pathname, searchParams } = url
  const scoped = searchParams.get("processInstanceId") === ORDER_INSTANCE
  switch (true) {
    case pathname === INSTANCE:
      return { status: 200, body: orderInstance(definitionId) }
    case pathname === `${INSTANCE}/activity-instances`:
      return { status: 200, body: ACTIVITY_TREE }
    case pathname === `${INSTANCE}/variables`:
      return { status: 200, body: { orderId: { type: "Long", value: 7, valueInfo: {} } } }
    case pathname === `/engine-rest/task/${ORDER_TASK}`:
      return { status: 200, body: orderTask(definitionId) }
    case pathname === `/engine-rest/task/${ORDER_TASK}/variables`:
      return { status: 200, body: {} }
    case scoped && pathname === "/engine-rest/task":
      return { status: 200, body: [orderTask(definitionId)] }
    case scoped && pathname === "/engine-rest/task/count":
      return { status: 200, body: { count: 1 } }
    case scoped && pathname === "/engine-rest/incident":
      return { status: 200, body: [] }
    case scoped && pathname === "/engine-rest/incident/count":
      return { status: 200, body: { count: 0 } }
    default:
      return null
  }
}

/** Whether a request is one of the instance's writes: its variable's, its task's completion or its cancel. */
function isWrite(method: string, pathname: string): boolean {
  return (
    (method === "PUT" && pathname.startsWith(`${INSTANCE}/variables/`)) ||
    (method === "POST" && pathname === `/engine-rest/task/${ORDER_TASK}/complete`) ||
    (method === "DELETE" && pathname === INSTANCE)
  )
}

/** The order instance over the invoice's version `definitionId`: its routes and what it was written. */
export function createOrderInstance(definitionId: string) {
  const writes: RecordedWrite[] = []
  return {
    route(method: string, url: URL, body: string): Reply | null {
      if (!isWrite(method, url.pathname)) return method === "GET" ? read(url, definitionId) : null
      writes.push({ method, path: url.pathname, body })
      return { status: 204, body: undefined }
    },
    writes: (): readonly RecordedWrite[] => writes,
  }
}
