import { describe, expect, it } from "vitest"
import type { EngineReply } from "./fake-c8-cluster.js"
import { NOW } from "./goldens.js"
import { TENANTS } from "./medium-c8-processes.js"
import { answerOf } from "./medium-c8-routes.js"
import { FAILED, LINES, SETTLED } from "./medium-c8-settlement.js"
import { COUNTED, MediumCluster } from "./medium-c8-world.js"

/**
 * The processes of the medium Camunda 8 cluster past every cap (medium-c8-processes.ts,
 * medium-c8-settlement.ts) answer as a cluster does, or the request-count golden of Camunda 8
 * would count reads no cluster sends: `shipping` once per tenant, its statistics per tenant agreeing
 * with the searches by tenant; eu's call activity past 10,000 incidents of its own, more of them in
 * the last hour than a scan of 1,000 holds, and no billing carrying the tag it binds by; the
 * settlement run's lists past 10,000 rows, a row by its key the one its list holds, whole, its steps
 * in key order the ones its newest-first list holds; refund's deleted latest version listed as the
 * latest beside the version before it. On a small cluster with all of them, read in-process, each
 * search in a shape c8-core's client sends.
 */

const cluster = new MediumCluster({
  keys: 4,
  outage: false,
  tenants: true,
  settlement: true,
  retired: true,
})

type Json = Record<string, unknown>
type Page = { items: Json[]; page: { totalItems: number; hasMoreTotalItems: boolean } & Json }

/** The cluster's answer to a GET, or to a POST of `body`; it must read every field. */
function ask(target: string, body?: Json): EngineReply {
  const method = body === undefined ? "GET" : "POST"
  const answered = answerOf(cluster, { method, target, body: body && JSON.stringify(body) })
  expect(answered.unread, target).toEqual([])
  return answered.reply
}

const pageOf = (reply: EngineReply) => reply.body as Page

const NEWEST_FIRST = [
  { field: "startDate", order: "DESC" },
  { field: "processInstanceKey", order: "ASC" },
]
const NEWEST_INCIDENTS_FIRST = [
  { field: "creationTime", order: "DESC" },
  { field: "incidentKey", order: "ASC" },
]
const running = { endDate: { $exists: false } }

const instances = (filter: Json, page: Json = { limit: 0 }) =>
  pageOf(ask("/v2/process-instances/search", { filter, sort: NEWEST_FIRST, page }))
const incidents = (filter: Json, page: Json = { limit: 0 }) =>
  pageOf(
    ask("/v2/incidents/search", {
      filter: { ...filter, state: "ACTIVE" },
      sort: NEWEST_INCIDENTS_FIRST,
      page,
    }),
  )

/** Every row of a search, page by page as c8-core reads it, by the cursor of the page before. */
function walk(read: (page: Json) => Page): Json[] {
  const rows: Json[] = []
  let after: string | undefined
  for (;;) {
    const { items, page } = read({ limit: 500, ...(after === undefined ? {} : { after }) })
    rows.push(...items)
    if (items.length < 500) return rows
    after = String(page.endCursor)
  }
}

const [unbound] = cluster.versionsOf("shipping", TENANTS.eu)
const unboundKey = cluster.definitionKeyOf(unbound)
const run = cluster.runOf({ version: cluster.versionsOf("settlement")[0], n: 0, ended: false })!
const RUN = String(run.key)

/** The run's element instances in key order, as a read of the scopes off its read path walks them. */
const elementsInKeyOrder = (page: Json) =>
  pageOf(
    ask("/v2/element-instances/search", {
      filter: { processInstanceKey: RUN },
      sort: [{ field: "elementInstanceKey", order: "ASC" }],
      page,
    }),
  )

/** The run's element instances, every one newest first or the active ones in start order. */
const elements = (filter: Json, order: string) => (page: Json) =>
  pageOf(
    ask("/v2/element-instances/search", {
      filter: { processInstanceKey: RUN, ...filter },
      sort: [
        { field: "startDate", order },
        { field: "elementInstanceKey", order },
      ],
      page,
    }),
  )

describe("the medium Camunda 8 cluster past every cap", () => {
  it("holds shipping once per tenant, its statistics per tenant agreeing with its searches", () => {
    const latest = pageOf(
      ask("/v2/process-definitions/search", {
        filter: { processDefinitionId: { $in: ["shipping"] }, isLatestVersion: true },
        page: { limit: 500 },
      }),
    ).items
    expect(latest.map(({ tenantId, version }) => [tenantId, version])).toEqual([
      [TENANTS.eu, 2],
      [TENANTS.us, 2],
    ])
    const rows = pageOf(
      ask("/v2/process-definitions/statistics/process-instances", {
        page: { from: 0, limit: 500 },
      }),
    ).items.filter(({ processDefinitionId }) => processDefinitionId === "shipping")
    expect(rows.map(({ tenantId }) => tenantId)).toEqual([TENANTS.eu, TENANTS.us])
    // A search counts to 10,000 and says it stopped; the statistics count on.
    const counted = (count: number) => ({
      totalItems: Math.min(count, COUNTED),
      hasMoreTotalItems: count > COUNTED,
    })
    const sum = (key: string) => rows.reduce((all, row) => all + Number(row[key]), 0)
    for (const row of rows) {
      const process = { processDefinitionId: "shipping", tenantId: row.tenantId, ...running }
      expect(instances({ ...process, hasIncident: true }).page).toMatchObject(
        counted(Number(row.activeInstancesWithIncidentCount)),
      )
      expect(instances({ ...process, hasIncident: false }).page).toMatchObject(
        counted(Number(row.activeInstancesWithoutIncidentCount)),
      )
    }
    // Without a tenant a search spans both; in the default tenant shipping holds none.
    const withoutIncident = { processDefinitionId: "shipping", ...running, hasIncident: false }
    expect(instances(withoutIncident).page).toMatchObject(
      counted(sum("activeInstancesWithoutIncidentCount")),
    )
    const inNone = { processDefinitionId: "shipping", tenantId: TENANTS.default }
    expect(instances(inNone).page.totalItems).toBe(0)
  })

  it("stops eu's call past 10,000 incidents of its own, more in the last hour than a scan holds", () => {
    const answer = ask(`/v2/process-definitions/${unboundKey}/statistics/element-instances`, {})
    const call = (answer.body as { items: Json[] }).items.find(
      ({ elementId }) => elementId === "callBilling",
    )
    expect(call).toMatchObject({ incidents: 10_800 })
    const own = incidents({ processDefinitionKey: unboundKey, elementId: "callBilling" })
    expect(own.page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    const byType = incidents({
      processDefinitionKey: unboundKey,
      errorType: "CALLED_ELEMENT_ERROR",
    })
    expect(byType.page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    const hourAgo = new Date(NOW - 60 * 60_000).toISOString()
    const window = { processDefinitionKey: unboundKey, creationTime: { $gte: hourAgo } }
    const lastHour = walk((page) => incidents(window, page))
    expect(lastHour.length).toBeGreaterThan(1_000)
    expect(lastHour.every(({ creationTime }) => String(creationTime) >= hourAgo)).toBe(true)
    expect(incidents(window).page.totalItems).toBe(lastHour.length)
    const tagged = pageOf(
      ask("/v2/process-definitions/search", {
        filter: { processDefinitionId: "billing", versionTag: "2026.11-eu" },
        sort: [{ field: "version", order: "DESC" }],
        page: { limit: 500 },
      }),
    )
    expect(tagged.items).toEqual([])
  })

  it("lists the run's steps, active element instances and variables past 10,000 rows", () => {
    const steps = walk(elements({}, "DESC"))
    expect(steps).toHaveLength(2 + LINES)
    expect(elements({}, "DESC")({ limit: 0 }).page).toMatchObject({
      totalItems: COUNTED,
      hasMoreTotalItems: true,
    })
    const keys = steps.map(({ elementInstanceKey }) => Number(elementInstanceKey))
    expect(keys).toEqual([...keys].sort((a, b) => b - a))
    const active = walk(elements({ state: "ACTIVE" }, "ASC"))
    expect(active).toHaveLength(1 + LINES - SETTLED)
    expect(active.filter(({ incidentKey }) => incidentKey !== null)).toHaveLength(FAILED)
    const variables = pageOf(
      ask("/v2/variables/search", {
        filter: { processInstanceKey: { $in: [RUN] } },
        page: { limit: 1000 },
      }),
    )
    expect(variables.page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    // The first 1,000 by key: the run's own two, then the settled lines', each scoped to its line.
    const scopes = variables.items.slice(2).map(({ scopeKey }) => String(scopeKey))
    // Every step in key order, as a read of the scopes past the newest 10,000 walks them.
    const inKeyOrder = walk(elementsInKeyOrder)
    expect(inKeyOrder).toEqual([...steps].reverse())
    const oldestRead = Math.min(...keys.slice(0, 10_000))
    for (const scope of [scopes[0], scopes.at(-1)!]) {
      // Past the newest 10,000 steps, older than each of them, in key order the step the list holds.
      const at = steps.findIndex(({ elementInstanceKey }) => elementInstanceKey === scope)
      expect(at).toBeGreaterThanOrEqual(10_000)
      expect(Number(scope)).toBeLessThan(oldestRead)
      expect(steps[at]).toMatchObject({ elementId: "settle", state: "COMPLETED" })
      expect(inKeyOrder.find(({ elementInstanceKey }) => elementInstanceKey === scope)).toEqual(
        steps[at],
      )
    }
    // A key of a variable names no step.
    const variableKey = String(run.key + 16 + 3 * LINES)
    expect(inKeyOrder.some(({ elementInstanceKey }) => elementInstanceKey === variableKey)).toBe(
      false,
    )
  })

  it("gives the run's incidents and their jobs by key as its lists hold them", () => {
    const open = walk((page) => incidents({ processInstanceKey: { $in: [RUN] } }, page))
    expect(open).toHaveLength(FAILED)
    const [newest] = open
    expect(ask(`/v2/incidents/${String(newest.incidentKey)}`).body).toEqual(newest)
    const element = walk(elements({ state: "ACTIVE" }, "ASC")).find(
      ({ elementInstanceKey }) => elementInstanceKey === newest.elementInstanceKey,
    )
    expect(element).toMatchObject({ state: "ACTIVE", incidentKey: newest.incidentKey })
    // Their jobs by key, whole, as the jobs of their element instances.
    const failed = open.slice(0, 3)
    const jobs = (filter: Json) =>
      pageOf(ask("/v2/jobs/search", { filter, page: { limit: 500 } })).items
    const byKey = jobs({ jobKey: { $in: failed.map(({ jobKey }) => jobKey) } })
    const keys = failed.map(({ elementInstanceKey }) => elementInstanceKey)
    expect(byKey).toEqual(jobs({ processInstanceKey: RUN, elementInstanceKey: { $in: keys } }))
    expect(byKey.map(({ jobKey, state, retries }) => [jobKey, state, retries])).toEqual(
      failed.map(({ jobKey }) => [jobKey, "FAILED", 0]).reverse(),
    )
    const statistics = ask(
      `/v2/process-definitions/${run.definitionKey}/statistics/element-instances`,
      {},
    )
    expect((statistics.body as { items: Json[] }).items).toContainEqual(
      expect.objectContaining({
        elementId: "settle",
        active: LINES - SETTLED - FAILED,
        incidents: FAILED,
        completed: SETTLED,
      }),
    )
  })

  it("lists refund's deleted latest version as the latest, beside the version before it", () => {
    const definitions = (filter: Json, sort?: Json[]) =>
      pageOf(ask("/v2/process-definitions/search", { filter, sort, page: { limit: 500 } })).items
    const refund = { processDefinitionId: { $in: ["refund"] } }
    const shown = ({ version, state }: Json) => [version, state ?? "kept"]
    expect(definitions({ ...refund, isLatestVersion: true }).map(shown)).toEqual([[2, "DELETED"]])
    const versions = definitions(refund, [{ field: "version", order: "DESC" }])
    expect(versions.map(shown)).toEqual([
      [2, "DELETED"],
      [1, "kept"],
    ])
    // Its instances went with it; the version before it holds ended ones alone.
    const [deleted, kept] = versions.map(({ processDefinitionKey }) => processDefinitionKey)
    expect(instances({ processDefinitionKey: deleted }).page.totalItems).toBe(0)
    expect(instances({ processDefinitionKey: kept, ...running }).page.totalItems).toBe(0)
    expect(instances({ processDefinitionKey: kept }).page.totalItems).toBeGreaterThan(0)
  })
})
