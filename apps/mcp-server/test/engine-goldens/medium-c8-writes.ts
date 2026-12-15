import { problemOf } from "./c8-cluster-world.js"
import type { EngineReply } from "./fake-c8-cluster.js"
import { instanceAt } from "./medium-c8-instance-search.js"
import type { Route } from "./medium-c8-routes.js"
import { incidentRow, jobRows } from "./medium-c8-rows.js"
import { runJobs } from "./medium-c8-run-reads.js"
import type { SearchBody } from "./medium-c8-search.js"
import { lineOf } from "./medium-c8-settlement.js"
import type { MediumCluster } from "./medium-c8-world.js"

/**
 * The writes the medium Camunda 8 cluster (medium-c8-routes.ts) takes, for the operator tasks that
 * write to it (#942): the four requests of c8-core's three writes, by the key in their path, each
 * body read whole and answered 204 as 8.9.28 answers it. The retry's two, an open job's retries
 * (`PATCH /v2/jobs/{key}`, `{changeset: {retries}, operationReference}`) and an open incident's
 * resolution; a variable of a running instance's own scope (`variables` of one name, `local`);
 * a running root instance's cancellation. A key it holds no such object by is the cluster's
 * NOT_FOUND, a called instance's cancel its 409 naming the root, each in 8.9's words, and a part
 * it reads missing or of another shape its 400. A part no route reads is answered but named in
 * `unread`, which fails a replay (`unanswered`). It takes a write to any open job, open incident or
 * running instance alike, so a task names the key it wrote to (`ClusterOperation.key`). No write
 * changes the world: a read after it answers as before.
 */

const NO_CONTENT: EngineReply = { status: 204, raw: "" }

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** A reference c8-core mints: a positive whole number. */
const isReference = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0

/** The cluster's 400 for a body it does not take. */
const invalid = (path: string) =>
  problemOf(400, "INVALID_ARGUMENT", "The world takes this write in c8-core's body alone.", path)

/** The cluster's NOT_FOUND in 8.9's words, `detail`. */
const notFound = (detail: string, path: string) => problemOf(404, "NOT_FOUND", detail, path)

/** Whether `key` is an open job: an instance's at its service task, or a settlement line's. */
function holdsJob(cluster: MediumCluster, key: string): boolean {
  const at = cluster.rowAt(key)
  if (at === undefined) return false
  const run = cluster.runOf(at.instance)
  const jobs = run === undefined ? jobRows(cluster, at.instance) : runJobs(run, undefined, [key])
  return jobs.some(({ jobKey }) => jobKey === key)
}

/** Whether `key` is an open incident, as `GET /v2/incidents/{key}` answers it. */
function holdsIncident(cluster: MediumCluster, key: string): boolean {
  const at = cluster.rowAt(key)
  if (at === undefined) return false
  const run = cluster.runOf(at.instance)
  const line = run === undefined ? undefined : lineOf(run, key, "incident")
  return incidentRow(cluster, { instance: at.instance, line })?.incidentKey === key
}

/** A running instance by its key. */
const runningAt = (cluster: MediumCluster, key: string) =>
  instanceAt(cluster, key).find((instance) => !instance.ended)

function retries(cluster: MediumCluster, body: SearchBody, key: string): EngineReply {
  const path = `/v2/jobs/${key}`
  const [changeset, reference] = [body.part("changeset"), body.part("operationReference")]
  const shaped = isRecord(changeset) && Object.keys(changeset).join() === "retries"
  if (!shaped || !Number.isSafeInteger(changeset.retries) || !isReference(reference)) {
    return invalid(path)
  }
  if (holdsJob(cluster, key)) return NO_CONTENT
  const detail = `Expected to update job with key '${key}', but no such job was found`
  return notFound(detail, path)
}

function resolution(cluster: MediumCluster, body: SearchBody, key: string): EngineReply {
  const path = `/v2/incidents/${key}/resolution`
  if (!isReference(body.part("operationReference"))) return invalid(path)
  if (holdsIncident(cluster, key)) return NO_CONTENT
  const detail = `Expected to resolve incident with key '${key}', but no such incident was found`
  return notFound(detail, path)
}

function variables(cluster: MediumCluster, body: SearchBody, key: string): EngineReply {
  const path = `/v2/element-instances/${key}/variables`
  const changed = body.part("variables")
  const [local, reference] = [body.part("local"), body.part("operationReference")]
  const one = isRecord(changed) && Object.keys(changed).length === 1
  if (!one || local !== true || !isReference(reference)) {
    return invalid(path)
  }
  if (runningAt(cluster, key) !== undefined) return NO_CONTENT
  const detail = `Expected to update variables for element with key '${key}', but no such element was found`
  return notFound(detail, path)
}

function cancellation(cluster: MediumCluster, body: SearchBody, key: string): EngineReply {
  const path = `/v2/process-instances/${key}/cancellation`
  if (!isReference(body.part("operationReference"))) return invalid(path)
  const instance = runningAt(cluster, key)
  const prefix = `Expected to cancel a process instance with key '${key}', but`
  if (instance === undefined) return notFound(`${prefix} no such process was found`, path)
  const caller = cluster.callerOf(instance)
  if (caller === undefined) return NO_CONTENT
  const root = cluster.keyOf(caller)
  const detail = `${prefix} it is created by a parent process instance. Cancel the root process instance '${root}' instead.`
  return problemOf(409, "INVALID_STATE", detail, path)
}

/** The routes of the writes `cluster` takes, by method and path template. */
export function clusterWrites(cluster: MediumCluster): Readonly<Record<string, Route>> {
  return {
    "PATCH /v2/jobs/{key}": (body, key) => retries(cluster, body, key),
    "POST /v2/incidents/{key}/resolution": (body, key) => resolution(cluster, body, key),
    "PUT /v2/element-instances/{key}/variables": (body, key) => variables(cluster, body, key),
    "POST /v2/process-instances/{key}/cancellation": (body, key) =>
      cancellation(cluster, body, key),
  }
}
