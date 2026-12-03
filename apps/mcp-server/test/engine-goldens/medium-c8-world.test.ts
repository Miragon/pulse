import { describe, expect, it } from "vitest"
import type { EngineReply } from "./fake-c8-cluster.js"
import { answerOf, clusterOperations } from "./medium-c8-routes.js"
import { COMPOSED, SEARCH_SHAPES } from "./medium-c8-shapes.js"
import { COUNTED, MediumCluster, PART } from "./medium-c8-world.js"

/**
 * The medium Camunda 8 cluster (medium-c8-world.ts) answers as a cluster does, or the request-count
 * golden of Camunda 8 would count reads no cluster sends: it has the owner's size, each count is
 * the length of the list it counts up to 10,000 and a lower bound beyond, each page holds the rows
 * of the order asked for, the statistics agree with the searches, each object read by its key is
 * the one the searches hold, a request it cannot answer as asked says so, and every search but the
 * two whose filter a call composes declares its shapes (medium-c8-shapes.ts). On a small cluster
 * with payment's outage, read in-process.
 */

const cluster = new MediumCluster({ keys: 4, outage: true })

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

const running = { endDate: { $exists: false } }
const p04 = cluster.versionsOf("process-04")
const p04Key = cluster.definitionKeyOf(p04[0])
const payment = cluster.versionsOf("payment")[0]

describe("the medium Camunda 8 cluster", () => {
  it("has the owner's size: the medium engine's world and payment's outage past 10,000", () => {
    const prod = new MediumCluster({ keys: 30, outage: true })
    const sum = (key: "running" | "ended", of = prod.versions) =>
      of.reduce((all, version) => all + version[key], 0)
    expect([prod.processes().length, prod.versions.length]).toEqual([32, 307])
    expect([sum("running", prod.world.versions), sum("ended", prod.world.versions)]).toEqual([
      28_909, 212_003,
    ])
    expect([sum("running"), sum("ended")]).toEqual([44_529, 362_003])
    const latest = prod.versionsOf("payment")[0]
    const failed = prod.running(latest, (fact) => fact.state === "chargeFailed")
    expect([latest.running, failed[0].count]).toEqual([15_500, 13_175])
  })

  it("counts every list to its length, and lists it newest first, each row once", () => {
    const searches: Array<[Json, (filter: Json, page?: Json) => Page]> = [
      [{ processDefinitionId: "process-04" }, instances],
      [{ processDefinitionKey: p04Key, ...running, hasIncident: true }, instances],
      [{ processDefinitionId: "billing", ...running }, instances],
      [
        {
          processDefinitionId: "process-01",
          elementId: "review",
          elementInstanceState: "ACTIVE",
          ...running,
        },
        instances,
      ],
      [{ processDefinitionId: "process-04" }, incidents],
      [{ processDefinitionKey: p04Key, elementId: "notify" }, incidents],
    ]
    for (const [filter, search] of searches) {
      const { page } = search(filter)
      const rows = walk((window) => search(filter, window))
      expect(page.hasMoreTotalItems, JSON.stringify(filter)).toBe(false)
      expect(rows, JSON.stringify(filter)).toHaveLength(page.totalItems)
      const keys = rows.map((row) => String(row.incidentKey ?? row.processInstanceKey))
      expect(new Set(keys).size).toBe(rows.length)
      const times = rows.map((row) => String(row.creationTime ?? row.startDate))
      expect(times).toEqual([...times].sort().reverse())
    }
  })

  it("counts a window of starts or ends as its rows' times hold them, from $gte to before $lt", () => {
    const process = { processDefinitionId: "process-04" }
    const rows = walk((window) => instances(process, window))
    const at = (time: unknown) => (typeof time === "string" ? Date.parse(time) : NaN)
    const from = at(rows[Math.floor(rows.length / 3)]?.startDate)
    const to = at(rows[0]?.startDate)
    const window = { $gte: new Date(from).toISOString(), $lt: new Date(to).toISOString() }
    const held = (field: string) =>
      rows.filter((row) => at(row[field]) >= from && at(row[field]) < to).length
    for (const field of ["startDate", "endDate"]) {
      const { page } = instances({ ...process, [field]: window })
      expect(page.totalItems, field).toBe(held(field))
      expect(page.totalItems, field).toBeGreaterThan(0)
    }
    // An end window never holds a running instance, and a window narrows the other fields too.
    const ended = rows.filter((row) => row.endDate !== null).length
    const always = { $gte: "2000-01-01T00:00:00.000Z" }
    expect(instances({ ...process, endDate: always }).page.totalItems).toBe(ended)
    const withIncident = { ...process, ...running, hasIncident: true }
    expect(instances({ ...withIncident, startDate: always }).page.totalItems).toBe(
      instances(withIncident).page.totalItems,
    )
  })

  it("counts to 10,000 and says it stopped, where the statistics count on", () => {
    const failed = incidents({ processDefinitionId: "payment" })
    expect(failed.page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    const paymentKey = cluster.definitionKeyOf(payment)
    const counted = instances({ processDefinitionKey: paymentKey, ...running })
    expect(counted.page).toMatchObject({ totalItems: COUNTED, hasMoreTotalItems: true })
    const statistics = pageOf(
      ask("/v2/process-definitions/statistics/process-instances-by-version", {
        filter: { processDefinitionId: "payment" },
        page: { from: 0, limit: 500 },
      }),
    )
    expect(statistics.items.at(-1)).toMatchObject({
      processDefinitionKey: paymentKey,
      activeInstancesWithIncidentCount: 13_175,
      activeInstancesWithoutIncidentCount: 2_325,
    })
  })

  it("agrees with its searches in its statistics, per process, per version and per element", () => {
    const processes = pageOf(
      ask("/v2/process-definitions/statistics/process-instances", {
        page: { from: 0, limit: 500 },
      }),
    ).items
    for (const row of processes.filter(
      ({ processDefinitionId }) => processDefinitionId !== "payment",
    )) {
      const process = { processDefinitionId: row.processDefinitionId, ...running }
      expect([
        instances({ ...process, hasIncident: true }).page.totalItems,
        instances({ ...process, hasIncident: false }).page.totalItems,
      ]).toEqual([row.activeInstancesWithIncidentCount, row.activeInstancesWithoutIncidentCount])
    }
    for (const version of p04) {
      const key = cluster.definitionKeyOf(version)
      const answer = ask(`/v2/process-definitions/${key}/statistics/element-instances`, {})
      for (const element of (answer.body as { items: Json[] }).items) {
        const waiting = instances({
          processDefinitionKey: key,
          elementId: element.elementId,
          elementInstanceState: "ACTIVE",
          ...running,
        })
        expect(waiting.page.totalItems).toBe(Number(element.active) + Number(element.incidents))
        const raised = incidents({ processDefinitionKey: key, elementId: element.elementId })
        // A caller's call activity shows the incidents of the instances it called; it raised none.
        const own = element.elementId === "callBilling" ? 0 : Number(element.incidents)
        expect([element.elementId, raised.page.totalItems]).toEqual([element.elementId, own])
      }
    }
  })

  it("gives each object by its key as its searches list it, and NOT_FOUND for a key it never gave", () => {
    // process-02 calls nothing: its newest instance with an incident raised it itself.
    const p02Key = cluster.definitionKeyOf(cluster.versionsOf("process-02")[0])
    const [row] = instances(
      { processDefinitionKey: p02Key, ...running, hasIncident: true },
      { limit: 1 },
    ).items
    const key = String(row.processInstanceKey)
    expect(ask(`/v2/process-instances/${key}`).body).toEqual(row)
    const [incident] = incidents({ processInstanceKey: { $in: [key] } }, { limit: 5 }).items
    expect(ask(`/v2/incidents/${String(incident.incidentKey)}`).body).toEqual(incident)
    const elements = pageOf(
      ask("/v2/element-instances/search", {
        filter: { processInstanceKey: key, state: "ACTIVE" },
        sort: [
          { field: "startDate", order: "ASC" },
          { field: "elementInstanceKey", order: "ASC" },
        ],
        page: { limit: 500 },
      }),
    ).items
    expect(elements.map(({ elementId, incidentKey }) => [elementId, incidentKey])).toEqual([
      [incident.elementId, incident.incidentKey],
    ])
    // Every step in key order, as a read of the scopes past the newest steps walks them.
    const steps = (sort: Json[]) =>
      pageOf(
        ask("/v2/element-instances/search", {
          filter: { processInstanceKey: key },
          sort,
          page: { limit: 500 },
        }),
      ).items
    const inKeyOrder = steps([{ field: "elementInstanceKey", order: "ASC" }])
    const newestFirst = steps([
      { field: "startDate", order: "DESC" },
      { field: "elementInstanceKey", order: "DESC" },
    ])
    const keyOf = (step: Json) => BigInt(String(step.elementInstanceKey))
    expect(inKeyOrder).toEqual([...newestFirst].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1)))
    expect(inKeyOrder).toContainEqual(elements[0])
    const definition = ask(`/v2/process-definitions/${p04Key}`).body as Json
    expect(definition).toMatchObject({ processDefinitionId: "process-04", version: p04[0].version })
    for (const unknown of [String(Number(key) + PART.task), "9007199254740991"]) {
      expect(ask(`/v2/process-instances/${unknown}`)).toMatchObject({
        status: 404,
        body: { title: "NOT_FOUND" },
      })
    }
  })

  it("refuses a definition search by keys as 8.9 and 8.10 do, and lists processes' versions as their GETs", () => {
    const search = "/v2/process-definitions/search"
    const refusal = (filter: Json) =>
      answerOf(cluster, { method: "POST", target: search, body: JSON.stringify({ filter }) }).reply
    const unparsed = (field: string) => ({
      status: 400,
      body: { title: "Bad Request", detail: `Request property [filter.${field}] cannot be parsed` },
    })
    expect(refusal({ processDefinitionKey: { $in: [p04Key] } })).toMatchObject(
      unparsed("processDefinitionKey"),
    )
    expect(refusal({ processDefinitionKey: { $eq: p04Key } })).toMatchObject(
      unparsed("processDefinitionKey"),
    )
    expect(refusal({ $or: [{ processDefinitionId: "process-04" }] })).toMatchObject(unparsed("$or"))
    // The versions of a page's processes, newest first, as c8-core's versionsAmong reads them.
    const versions = pageOf(
      ask(search, {
        filter: { processDefinitionId: { $in: ["process-04", "payment"] } },
        sort: [{ field: "version", order: "DESC" }],
        page: { limit: 500 },
      }),
    ).items
    expect(versions.map(({ version }) => version)).toEqual(
      [...p04, ...cluster.versionsOf("payment")]
        .map(({ version }) => version)
        .sort((a, b) => b - a),
    )
    for (const row of versions) {
      expect(ask(`/v2/process-definitions/${String(row.processDefinitionKey)}`).body).toEqual(row)
    }
  })

  it("hands a called instance its caller's business id, so the search by it finds both", () => {
    const caller = { version: cluster.versionsOf("process-01")[0], n: 5, ended: false }
    const called = cluster.calledBy(caller)!
    const key = cluster.keyOf(caller)
    const found = instances({ businessId: `bk-${key}` }, { limit: 20 }).items
    expect(found.map(({ processInstanceKey }) => processInstanceKey).sort()).toEqual(
      [key, cluster.keyOf(called)].sort(),
    )
    const children = instances({ parentProcessInstanceKey: { $in: [key] } }, { limit: 51 }).items
    expect(children).toEqual([expect.objectContaining({ parentProcessInstanceKey: key })])
    expect(incidents({ processInstanceKey: { $in: [key] } }).page.totalItems).toBe(0)
    expect(
      incidents({ processInstanceKey: { $in: [cluster.keyOf(called)] } }).page.totalItems,
    ).toBe(1)
  })

  it("says what it cannot answer as asked: a field, an operator, an order, a page field, a shape, a path", () => {
    const unread = (target: string, body: Json) =>
      answerOf(cluster, { method: "POST", target, body: JSON.stringify(body) }).unread
    const search = "/v2/process-instances/search"
    expect(unread(search, { filter: { tags: ["a"] }, sort: NEWEST_FIRST })).toEqual(["filter.tags"])
    expect(
      unread(search, { filter: { businessId: { $like: "bk-*" } }, sort: NEWEST_FIRST }),
    ).toEqual(["filter.businessId"])
    expect(unread(search, { sort: [{ field: "endDate", order: "DESC" }] })).toEqual(["sort"])
    expect(unread(search, { sort: NEWEST_FIRST, page: { from: 0 } })).toEqual(["page.from"])
    // A page past the spec's 10,000 rows, which Elasticsearch fails; c8-core asks 1,001 at most.
    expect(unread(search, { sort: NEWEST_FIRST, page: { limit: 10_000 } })).toEqual([])
    expect(unread(search, { sort: NEWEST_FIRST, page: { limit: 10_001 } })).toEqual(["page.limit"])
    // A fixed read in a shape c8-core's client does not send: latestOf names its processes by $in.
    const latestOf = { processDefinitionId: "payment", isLatestVersion: true }
    expect(unread("/v2/process-definitions/search", { filter: latestOf })).toEqual([
      "undeclared shape isLatestVersion, processDefinitionId",
    ])
    const lacking = answerOf(cluster, { method: "GET", target: "/v2/decision-definitions/1" })
    expect([lacking.operation, lacking.reply.status]).toEqual([
      "unanswered: GET /v2/decision-definitions/{key}",
      404,
    ])
  })

  it("declares the shapes of every search but the two whose filter a call composes", () => {
    const searches = clusterOperations(cluster).filter((operation) => operation.startsWith("POST"))
    const unshaped = searches.filter((operation) => !Object.hasOwn(SEARCH_SHAPES, operation))
    expect(unshaped.sort()).toEqual([...COMPOSED].sort())
    expect(Object.keys(SEARCH_SHAPES).every((operation) => searches.includes(operation))).toBe(true)
  })
})
