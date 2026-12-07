import { describe, expect, it } from "vitest"
import type { EngineReply } from "./fake-c8-cluster.js"
import { answerOf } from "./medium-c8-routes.js"
import { COUNTED, MediumCluster, tenantOf } from "./medium-c8-world.js"

/**
 * The open user tasks of the medium Camunda 8 cluster beyond one instance (medium-c8-tasks.ts,
 * slice U3 of #841) answer as a cluster does, or the request-count golden of Camunda 8 would
 * count reads no cluster sends: a version's and a process's in its tenant at the review, the
 * oldest first, page after page by cursor, each once, as many as it counts and as the instances
 * waiting in review there, the process's its versions' together; at another element none; and no
 * job of a job-worker user task. On a small cluster with every process of its own, read
 * in-process, each search in a shape c8-core's client sends.
 */

const cluster = new MediumCluster({ keys: 4, outage: true, tenants: true, settlement: true })

type Json = Record<string, unknown>
type Page = {
  items: Json[]
  page: { totalItems: number; hasMoreTotalItems: boolean; endCursor: string | null }
}

const OPEN = {
  state: { $in: ["CREATING", "CREATED", "ASSIGNING", "UPDATING", "COMPLETING", "CANCELING"] },
}
const OLDEST_FIRST = [{ field: "creationDate", order: "ASC" }]

/** The cluster's answer to a search of `path` sorted by `sort`; it must read every field. */
function search(path: string, sort: readonly Json[], filter: Json, page: Json): EngineReply {
  const body = JSON.stringify({ filter, sort, page })
  const answered = answerOf(cluster, { method: "POST", target: path, body })
  expect(answered.unread).toEqual([])
  return answered.reply
}

const pageOf = (filter: Json, page: Json = { limit: 0 }) =>
  search("/v2/user-tasks/search", OLDEST_FIRST, { ...filter, ...OPEN }, page).body as Page

/** Every task of `filter`, page after page by the cursor of the page before. */
function walk(filter: Json, limit = 1_000): Json[] {
  const rows: Json[] = []
  let after: string | null | undefined
  for (;;) {
    const { items, page } = pageOf(filter, { limit, ...(after ? { after } : {}) })
    rows.push(...items)
    if (items.length < limit || page.endCursor === null) return rows
    after = page.endCursor
  }
}

/** The instances of a version waiting in review. */
const inReview = (version: (typeof cluster.versions)[number]) =>
  cluster
    .running(version, (fact) => fact.state === "review")
    .reduce((sum, { count }) => sum + count, 0)

describe("the open user tasks of the medium Camunda 8 cluster", () => {
  it("lists a version's and a process's in its tenant at the review, the oldest first, each once, as many as wait there", () => {
    const byProcess = new Map<string, number>()
    for (const version of cluster.versions) {
      const of = { processDefinitionKey: cluster.definitionKeyOf(version), elementId: "review" }
      const rows = walk(of)
      const created = rows.map((row) => Date.parse(String(row.creationDate)))
      expect(
        created.every((at, j) => j === 0 || created[j - 1] <= at),
        version.key,
      ).toBe(true)
      expect(new Set(rows.map((row) => row.userTaskKey)).size).toBe(rows.length)
      expect(rows.every((row) => row.elementId === "review" && row.state === "CREATED")).toBe(true)
      expect(rows.every((row) => row.processDefinitionVersion === version.version)).toBe(true)
      expect(rows.length, version.key).toBe(inReview(version))
      expect(pageOf(of).page.totalItems).toBe(Math.min(rows.length, COUNTED))
      const process = `${version.key}@${tenantOf(version)}`
      byProcess.set(process, (byProcess.get(process) ?? 0) + rows.length)
    }
    for (const [process, count] of byProcess) {
      const [processDefinitionId, tenantId] = process.split("@")
      const inTenant = { processDefinitionId, tenantId, elementId: "review" }
      expect(walk(inTenant).length, process).toBe(count)
    }
    expect([...byProcess.values()].some((count) => count > 0)).toBe(true)
  })

  it("lists none at another element, and no job of a job-worker user task", () => {
    const [version] = cluster.versions
    const of = { processDefinitionKey: cluster.definitionKeyOf(version) }
    expect(pageOf({ ...of, elementId: "charge" }).page.totalItems).toBe(0)
    const jobs = search(
      "/v2/jobs/search",
      [
        { field: "retries", order: "ASC" },
        { field: "jobKey", order: "ASC" },
      ],
      {
        ...of,
        elementId: "review",
        endTime: { $exists: false },
        state: { $neq: "ERROR_THROWN" },
        type: "io.camunda.zeebe:userTask",
        kind: "BPMN_ELEMENT",
      },
      { limit: 0 },
    )
    expect((jobs.body as Page).page.totalItems).toBe(0)
  })
})
