import { describe, expect, it } from "vitest"
import type { EngineReply } from "./fake-c8-cluster.js"
import { TENANTS } from "./medium-c8-processes.js"
import { answerOf } from "./medium-c8-routes.js"
import { FAILED, LINES, SETTLED } from "./medium-c8-settlement.js"
import { COUNTED, MediumCluster, tenantOf } from "./medium-c8-world.js"

/**
 * The job list of the medium Camunda 8 cluster (medium-c8-jobs.ts, slice J4 of #841) answers as a
 * cluster does, or the request-count golden of Camunda 8 would count reads no cluster sends: the
 * open jobs the fewest retries first, then by key, page after page by cursor, each once; those
 * without retries a part of them, counted as the instances whose job failed for good there and the
 * settlement run's failed lines; a process's in one tenant its own alone; a count past 10,000 a
 * lower bound; a version's at each element together all of its own, none naming no element (#841
 * J6); a search the world does not tell apart refused. On a small cluster with every
 * process of its own, read in-process, each search in a shape c8-core's client sends.
 */

const cluster = new MediumCluster({ keys: 4, outage: true, tenants: true, settlement: true })

type Json = Record<string, unknown>
type Page = {
  items: Json[]
  page: { totalItems: number; hasMoreTotalItems: boolean; endCursor: string | null }
}

const FEWEST_RETRIES_FIRST = [
  { field: "retries", order: "ASC" },
  { field: "jobKey", order: "ASC" },
]
const OPEN = { endTime: { $exists: false }, state: { $neq: "ERROR_THROWN" } }
const WITHOUT_RETRIES = { ...OPEN, retries: { $lte: 0 } }

/** The cluster's answer to a job search of `filter`; it must read every field. */
function jobs(filter: Json, page: Json = { limit: 0 }): EngineReply {
  const body = JSON.stringify({ filter, sort: FEWEST_RETRIES_FIRST, page })
  const answered = answerOf(cluster, { method: "POST", target: "/v2/jobs/search", body })
  expect(answered.unread).toEqual([])
  return answered.reply
}

const pageOf = (filter: Json, page?: Json) => jobs(filter, page).body as Page

/** Every job of `filter`, page after page by the cursor of the page before. */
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

describe("the open jobs of the medium Camunda 8 cluster", () => {
  it("lists them the fewest retries first, then by key, each once, as many as it counts", () => {
    const rows = walk(OPEN, 5_000)
    const keyOf = (row: Json) => BigInt(String(row.jobKey))
    for (const [at, row] of rows.entries()) {
      const before = rows[at - 1]
      if (before === undefined) continue
      const order = Number(before.retries) - Number(row.retries)
      expect(order < 0 || (order === 0 && keyOf(before) < keyOf(row)), String(at)).toBe(true)
    }
    expect(new Set(rows.map(keyOf)).size).toBe(rows.length)
    const { page } = pageOf(OPEN)
    expect(page.hasMoreTotalItems).toBe(rows.length > COUNTED)
    expect(page.totalItems).toBe(Math.min(rows.length, COUNTED))
    expect(rows.every((row) => row.state !== "COMPLETED" && row.endTime === undefined)).toBe(true)
  })

  it("counts those without retries as the failed among them, the settlement run's failed lines too", () => {
    const failed = walk(WITHOUT_RETRIES)
    expect(failed.every((row) => row.retries === 0 && row.state === "FAILED")).toBe(true)
    expect(failed.filter((row) => row.processDefinitionId === "settlement")).toHaveLength(FAILED)
    expect(walk(OPEN).filter((row) => row.retries === 0)).toHaveLength(failed.length)
  })

  it("lists the run's open lines past 10,000, a lower bound, its settled ones none", () => {
    const run = { ...OPEN, processDefinitionId: "settlement", tenantId: TENANTS.default }
    const { page } = pageOf(run)
    expect(page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    expect(LINES - SETTLED).toBeGreaterThan(COUNTED)
  })

  it("lists a process's in one tenant its own alone", () => {
    const inUs = walk({ ...OPEN, processDefinitionId: "shipping", tenantId: TENANTS.us })
    const inEu = walk({ ...OPEN, processDefinitionId: "shipping", tenantId: TENANTS.eu })
    const every = walk({ ...OPEN, processDefinitionId: "shipping" })
    expect(inUs.every((row) => row.tenantId === TENANTS.us)).toBe(true)
    expect(inUs.length + inEu.length).toBe(every.length)
    expect(inUs.length).toBeGreaterThan(0)
  })

  it("lists a process's in its tenant and a version's at each element, together all of theirs, none naming no element", () => {
    const atEach = (of: Json) =>
      ["charge", "notify", "settle"].flatMap((elementId) =>
        walk({ ...of, elementId }).filter((row) => row.elementId === elementId),
      )
    const keysOf = (rows: readonly Json[]) => rows.map((row) => String(row.jobKey)).sort()
    for (const version of cluster.versions) {
      const key = cluster.definitionKeyOf(version)
      const process = { ...WITHOUT_RETRIES, processDefinitionId: version.key }
      const inTenant = { ...process, tenantId: tenantOf(version) }
      const of = { ...WITHOUT_RETRIES, processDefinitionKey: key }
      const all = walk(inTenant)
      const own = all.filter((row) => row.processDefinitionKey === key)
      expect(keysOf(atEach(of)), version.key).toEqual(keysOf(own))
      expect(keysOf(atEach(inTenant)), version.key).toEqual(keysOf(all))
      for (const scope of [of, inTenant]) {
        expect(pageOf({ ...scope, elementId: { $exists: false } }).page.totalItems).toBe(0)
      }
    }
  })

  it("refuses what it does not tell apart: ended jobs, another bound on the retries", () => {
    for (const filter of [{ state: { $neq: "ERROR_THROWN" } }, { ...OPEN, retries: { $lte: 1 } }]) {
      // Refused before the page is read: the golden counts such a request as unanswered.
      const body = JSON.stringify({ filter, sort: FEWEST_RETRIES_FIRST, page: { limit: 0 } })
      const { reply } = answerOf(cluster, { method: "POST", target: "/v2/jobs/search", body })
      expect(reply.status).toBe(400)
    }
  })
})
