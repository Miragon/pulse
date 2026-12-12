import { describe, expect, it } from "vitest"
import { answerOf } from "./medium-c8-routes.js"
import { clusterWrites } from "./medium-c8-writes.js"
import { MediumCluster, PART } from "./medium-c8-world.js"

/**
 * The writes of the medium Camunda 8 cluster (medium-c8-writes.ts) answer as a cluster on 8.9
 * does, or an operator task that writes would pass on a write no cluster takes: each of c8-core's
 * four write requests on an order whose charge failed answered 204 with its body read whole, a key
 * the cluster holds no such object by its NOT_FOUND, a called instance's cancel its 409 naming the
 * root, a part of another shape refused, and a part no route reads answered but named in
 * `unread`. Read in-process on the operator tasks' cluster, whose order n=6 of process-28's latest
 * version has its charge failed.
 */

const cluster = new MediumCluster({ keys: 30, outage: true })
const routes = clusterWrites(cluster)
const version = cluster.versionsOf("process-28")[0]
const failed = { version, n: 6, ended: false }
const ORDER = cluster.keyOf(failed)
const REFERENCE = 9007199254740991

/** The cluster's answer to a write of `body`: its status, its detail, what it did not read. */
function write(method: string, target: string, body: Record<string, unknown>) {
  const answered = answerOf(cluster, { method, target, body: JSON.stringify(body) }, routes)
  const { status = 200, body: problem } = answered.reply
  const detail = (problem as { detail?: string } | undefined)?.detail
  return { status, detail, unread: answered.unread }
}

const retry = (job: string, changeset: Record<string, unknown> = { retries: 1 }) =>
  write("PATCH", `/v2/jobs/${job}`, { changeset, operationReference: REFERENCE })
const resolve = (incident: string) =>
  write("POST", `/v2/incidents/${incident}/resolution`, { operationReference: REFERENCE })
const change = (instance: string, body: Record<string, unknown> = { local: true }) =>
  write("PUT", `/v2/element-instances/${instance}/variables`, {
    variables: { amount: 120 },
    operationReference: REFERENCE,
    ...body,
  })
const cancel = (instance: string, body: Record<string, unknown> = {}) =>
  write("POST", `/v2/process-instances/${instance}/cancellation`, {
    operationReference: REFERENCE,
    ...body,
  })

describe("the writes of the medium Camunda 8 cluster", () => {
  it("answers each of c8-core's writes on the failed order 204, its body read whole", () => {
    const taken = { status: 204, detail: undefined, unread: [] }
    expect(retry(cluster.keyOf(failed, PART.chargeJob))).toEqual(taken)
    expect(resolve(cluster.keyOf(failed, PART.incident))).toEqual(taken)
    expect(change(ORDER)).toEqual(taken)
    expect(cancel(ORDER)).toEqual(taken)
  })

  it("answers a key it holds no such object by with the cluster's NOT_FOUND, in 8.9's words", () => {
    const ended = cluster.keyOf({ version, n: 0, ended: true })
    // The instance's key is no job's and no incident's; an ended instance takes no write.
    expect(retry(ORDER)).toMatchObject({
      status: 404,
      detail: `Expected to update job with key '${ORDER}', but no such job was found`,
    })
    expect(resolve(ORDER)).toMatchObject({
      status: 404,
      detail: `Expected to resolve incident with key '${ORDER}', but no such incident was found`,
    })
    expect(change(ended)).toMatchObject({
      status: 404,
      detail: `Expected to update variables for element with key '${ended}', but no such element was found`,
    })
    expect(cancel(ended)).toMatchObject({
      status: 404,
      detail: `Expected to cancel a process instance with key '${ended}', but no such process was found`,
    })
  })

  it("refuses a called instance's cancel with its 409, naming the root", () => {
    const called = { version: cluster.versionsOf("billing")[0], n: 0, ended: false }
    const caller = cluster.callerOf(called)
    expect(caller).toBeDefined()
    const key = cluster.keyOf(called)
    expect(cancel(key)).toEqual({
      status: 409,
      detail: `Expected to cancel a process instance with key '${key}', but it is created by a parent process instance. Cancel the root process instance '${cluster.keyOf(caller!)}' instead.`,
      unread: [],
    })
  })

  it("refuses a part of another shape, and names a part it did not read", () => {
    const job = cluster.keyOf(failed, PART.chargeJob)
    expect(retry(job, { retries: 1, timeout: 5000 }).status).toBe(400)
    expect(change(ORDER, { local: false }).status).toBe(400)
    expect(change(ORDER, { local: true, variables: { amount: 120, orderId: "x" } }).status).toBe(
      400,
    )
    expect(cancel(ORDER, { operationReference: "ref" }).status).toBe(400)
    expect(cancel(ORDER, { reason: "No." })).toMatchObject({ status: 204, unread: ["reason"] })
  })
})
