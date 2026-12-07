import type { EngineReply } from "./fake-c8-cluster.js"
import { startOf, taskRows } from "./medium-c8-rows.js"
import { type SearchBody, segmentPage } from "./medium-c8-search.js"
import { type MediumCluster, tenantOf } from "./medium-c8-world.js"
import type { ClusterVersion } from "./medium-c8-processes.js"
import type { Segment, SortKey } from "./medium-segments.js"
import { TIMES } from "./medium-world.js"

/**
 * The open user tasks of the medium Camunda 8 cluster (medium-c8-world.ts) beyond one instance,
 * `POST /v2/user-tasks/search` as medium-c8-routes.ts answers it (#841, slice U3): of the whole
 * cluster, of a process (`processDefinitionId`) in a tenant (`tenantId`) or of a version
 * (`processDefinitionKey`), at one element or any, by the open states c8-core asks for, the oldest
 * first, paged by cursor and counted to 10,000. A running instance in review holds its review's
 * task, a Camunda user task (`taskRows`); the world draws no other user task, so no element but the
 * review holds one, and holds no job-worker user task (medium-c8-jobs.ts).
 */

const OLDEST_FIRST: readonly SortKey[] = [{ key: "creationDate", descending: false }]

/** The state every task of the world is in. */
const CREATED = "CREATED"

/** The tasks of the instances of `version` in review, as segments of their rows. */
function reviewTasks(cluster: MediumCluster, version: ClusterVersion): Segment[] {
  return cluster
    .running(version, (fact) => fact.state === "review")
    .map((segment) => ({
      count: segment.count,
      row: (j: number) => taskRows(cluster, segment.row(j))[0],
      keys: { creationDate: (j: number) => startOf(segment.row(j)) + TIMES.taskAfter },
    }))
}

/**
 * The open user tasks a search names, of a process in a tenant or of a version, at an element or
 * any, the oldest first.
 */
export function taskList(cluster: MediumCluster, search: SearchBody): EngineReply {
  search.sortedBy([["creationDate", "ASC"]])
  const states = search.values("state")
  const process = search.value("processDefinitionId")
  const tenant = search.value("tenantId")
  const key = search.value("processDefinitionKey")
  const element = search.value("elementId")
  const versions = cluster.versions.filter(
    (version) =>
      (process === undefined || version.key === process) &&
      (tenant === undefined || tenantOf(version) === tenant) &&
      (key === undefined || cluster.definitionKeyOf(version) === key),
  )
  const held =
    (states === undefined || states.includes(CREATED)) && (element ?? "review") === "review"
  const segments = held ? versions.flatMap((version) => reviewTasks(cluster, version)) : []
  return segmentPage(search.cursor(), segments, OLDEST_FIRST, (row) => row)
}
