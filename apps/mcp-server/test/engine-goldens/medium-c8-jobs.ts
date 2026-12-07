import { problemOf } from "./c8-cluster-world.js"
import type { EngineReply } from "./fake-c8-cluster.js"
import { jobRows } from "./medium-c8-rows.js"
import { type SearchBody, segmentPage } from "./medium-c8-search.js"
import { FAIL_EVERY, FAILED, LINES, runJobRow, SETTLED } from "./medium-c8-settlement.js"
import {
  type ClusterInstance,
  type MediumCluster,
  ownsIncident,
  PART,
  tenantOf,
} from "./medium-c8-world.js"
import { type ClusterVersion, ELEMENT_AT } from "./medium-c8-processes.js"
import type { Segment, SortKey } from "./medium-segments.js"

/**
 * The job list of the medium Camunda 8 cluster (medium-c8-world.ts), `POST /v2/jobs/search` beyond
 * one instance as medium-c8-routes.ts answers it (slice J4 of #841): the open jobs (no `endTime`,
 * not `ERROR_THROWN`), those without retries alone (`retries $lte 0`), of the whole cluster or of a
 * process, in every tenant or one, the fewest retries first, then by key, paged by cursor and
 * counted to 10,000. A running instance waiting at its charge or its notification holds that job,
 * failed for good where it raised its incident there (`jobRows`); the settlement run holds a job
 * per open order line, every 50th failed for good (medium-c8-settlement.ts), so the cluster that
 * holds it counts its open jobs past 10,000.
 */

const FEWEST_RETRIES_FIRST: readonly SortKey[] = [
  { key: "retries", descending: false },
  { key: "jobKey", descending: false },
]

/** The retries of a job that has not failed, and of one that failed for good. */
const RETRIES = { open: 3, failed: 0 } as const

/** The jobs of the instances of `version` waiting at `element`, failed for good or not. */
function waitingJobs(
  cluster: MediumCluster,
  version: ClusterVersion,
  element: "charge" | "notify",
  failed: boolean,
): Segment[] {
  const part = element === "charge" ? PART.chargeJob : PART.notifyJob
  const take = (fact: Parameters<typeof ownsIncident>[0]) =>
    ELEMENT_AT[fact.state] === element && ownsIncident(fact) === failed
  return cluster.running(version, take).map((segment) => ({
    count: segment.count,
    row: (j: number) => jobRows(cluster, segment.row(j))[0],
    keys: {
      retries: () => (failed ? RETRIES.failed : RETRIES.open),
      jobKey: (j: number) => segment.keys.id(j) + part,
    },
  }))
}

/** The `j`-th open order line of the run that has not failed: 49 of every 50 from the first open. */
const openLineOf = (j: number) =>
  SETTLED + Math.floor(j / (FAIL_EVERY - 1)) * FAIL_EVERY + 1 + (j % (FAIL_EVERY - 1))

/** The open order lines' jobs of the settlement run of `version`, failed for good or not. */
function runJobs(cluster: MediumCluster, version: ClusterVersion, failed: boolean): Segment[] {
  const instance: ClusterInstance = { version, n: 0, ended: false }
  const run = version.running > 0 ? cluster.runOf(instance) : undefined
  if (run === undefined) return []
  const lineOf = failed ? (j: number) => SETTLED + j * FAIL_EVERY : openLineOf
  const row = (j: number) => runJobRow(run, lineOf(j))
  return [
    {
      count: failed ? FAILED : LINES - SETTLED - FAILED,
      row,
      keys: {
        retries: () => (failed ? RETRIES.failed : RETRIES.open),
        jobKey: (j: number) => Number(row(j).jobKey),
      },
    },
  ]
}

/** The open jobs of `version`, those without retries alone where `withoutRetries`. */
function jobsOf(cluster: MediumCluster, version: ClusterVersion, withoutRetries: boolean) {
  const outcomes = withoutRetries ? [true] : [true, false]
  return outcomes.flatMap((failed) => [
    ...waitingJobs(cluster, version, "charge", failed),
    ...waitingJobs(cluster, version, "notify", failed),
    ...runJobs(cluster, version, failed),
  ])
}

/** A search the world does not answer as asked: `why`. */
const refused = (why: string): EngineReply =>
  problemOf(400, "INVALID_ARGUMENT", why, "/v2/jobs/search")

/**
 * The open jobs a search names, of a process (`processDefinitionId`) in a tenant (`tenantId`), those
 * without retries alone where it asks `retries $lte 0`, the fewest retries first, then by key.
 */
export function jobList(cluster: MediumCluster, search: SearchBody): EngineReply {
  search.sortedBy([
    ["retries", "ASC"],
    ["jobKey", "ASC"],
  ])
  const ended = search.exists("endTime")
  const state = search.operand("state", "$neq")
  if (ended !== false || state !== "ERROR_THROWN") {
    return refused("The world lists open jobs alone, with neither an end nor a thrown error.")
  }
  const retries = search.operand("retries", "$lte")
  if (retries !== undefined && retries !== 0) {
    return refused("The world tells the jobs apart by no retries alone.")
  }
  const process = search.value("processDefinitionId")
  const tenant = search.value("tenantId")
  const versions = cluster.versions.filter(
    (version) =>
      (process === undefined || version.key === process) &&
      (tenant === undefined || tenantOf(version) === tenant),
  )
  const segments = versions.flatMap((version) => jobsOf(cluster, version, retries === 0))
  return segmentPage(search.cursor(), segments, FEWEST_RETRIES_FIRST, (row) => row)
}
