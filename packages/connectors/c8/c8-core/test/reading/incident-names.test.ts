import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { FewAtOnce } from "../../src/reading/few-at-once.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import {
  clientWith,
  page,
  pagedByCursor,
  problem,
  type RestRoute,
  searchOf,
} from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const SEARCH = "POST /process-definitions/search"
const NEWEST_VERSIONS_FIRST = [{ field: "version", order: "DESC" }]

interface Version {
  readonly key: string
  readonly process: string
  readonly version: number
}

const versionsOf = (process: string, count: number, firstKey = 1000): Version[] =>
  Array.from({ length: count }, (_, index) => ({
    key: String(firstKey + index),
    process,
    version: index + 1,
  }))

const rowOf = ({ key, process, version }: Version) => definition(key, process, version)

function clusterOf(versions: readonly Version[]) {
  return (body: string) => {
    const among = (searchOf(body).filter.processDefinitionId as { $in: string[] }).$in
    const listed = versions
      .filter(({ process }) => among.includes(process))
      .toSorted((left, right) => right.version - left.version)
    return pagedByCursor(listed.map(rowOf))(body)
  }
}

const incidentsOn = (versions: readonly Version[]) =>
  versions.map(({ key, process }, index) =>
    incident(String(index + 1), { processDefinitionKey: key, processDefinitionId: process }),
  )

function searchWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  const routesOf = () => camunda.requests.map((request) => request.route)
  return {
    camunda,
    routesOf,
    incidents: new IncidentSearch(client, new DefinitionRefsCache(client)),
  }
}

const NINE = [...versionsOf("order", 5), ...versionsOf("label", 4, 2000)]

describe("the names of a page of incidents in more versions than are read at once", () => {
  test("come from one search of their processes, newest versions first, as each version's read by its key", async () => {
    const { camunda, routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(NINE)) },
      { route: SEARCH, answer: clusterOf(NINE) },
    ])

    const { items } = await incidents.search({}, { limit: 50 })

    expect(routesOf()).toEqual(["POST /incidents/search", SEARCH])
    expect(camunda.bodiesOf(SEARCH)).toEqual([
      {
        filter: { processDefinitionId: { $in: ["order", "label"] } },
        sort: NEWEST_VERSIONS_FIRST,
        page: { limit: 500 },
      },
    ])
    expect(items.map(({ definition: named }) => named)).toEqual(
      NINE.map(({ key, process, version }) => ({
        id: key,
        bpmnProcessId: process,
        tenantId: null,
        version,
        name: `${process} name`,
      })),
    )
  })

  test("read the version the search does not list by its key, and skip its rows where that finds none", async () => {
    const listed = NINE.slice(0, 7)
    const { routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(NINE)) },
      { route: SEARCH, answer: clusterOf(listed) },
      { route: "GET /process-definitions/2002", answer: rowOf(NINE[7]!) },
      { route: "GET /process-definitions/2003", answer: problem(404, "NOT_FOUND", "missing") },
    ])

    const { items } = await incidents.search({}, { limit: 50 })

    expect(items.map((item) => item.definition.id)).toEqual(NINE.slice(0, 8).map(({ key }) => key))
    expect(routesOf().toSorted()).toEqual([
      "GET /process-definitions/2002",
      "GET /process-definitions/2003",
      "POST /incidents/search",
      SEARCH,
    ])
  })

  test("name a later page from the versions the search read, and read a version gone again", async () => {
    const later = [...versionsOf("order", 6).slice(5), NINE[8]!]
    const { routesOf, incidents } = searchWith([
      {
        route: "POST /incidents/search",
        when: (body) => body.includes('"limit":2'),
        answer: page(incidentsOn(later)),
      },
      { route: "POST /incidents/search", answer: page(incidentsOn(NINE)) },
      { route: SEARCH, answer: clusterOf(versionsOf("order", 6)) },
      ...NINE.slice(5, 8).map((version) => ({
        route: `GET /process-definitions/${version.key}`,
        answer: rowOf(version),
      })),
      { route: "GET /process-definitions/2003", answer: problem(404, "NOT_FOUND", "missing") },
    ])

    await incidents.search({}, { limit: 50 })
    const { items } = await incidents.search({}, { limit: 2 })

    expect(items.map((item) => item.definition.version)).toEqual([6])
    expect(routesOf()).toEqual([
      "POST /incidents/search",
      SEARCH,
      "GET /process-definitions/2000",
      "GET /process-definitions/2001",
      "GET /process-definitions/2002",
      "GET /process-definitions/2003",
      "POST /incidents/search",
      "GET /process-definitions/2003",
    ])
  })

  test("fail where the search fails, and search again on the next page", async () => {
    const answers: unknown[] = [problem(503, "Service Unavailable", "down"), clusterOf(NINE)]
    const { routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(NINE)) },
      { route: SEARCH, answer: () => answers.shift() },
    ])

    await expect(incidents.search({}, { limit: 50 })).rejects.toMatchObject({
      failure: { kind: "answered", status: 503 },
    })
    const { items } = await incidents.search({}, { limit: 50 })

    expect(items).toHaveLength(NINE.length)
    expect(routesOf().filter((route) => route === SEARCH)).toHaveLength(2)
  })

  test("share one search between readers that ask at once", async () => {
    const { routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(NINE)) },
      { route: SEARCH, answer: clusterOf(NINE) },
    ])

    const pages = await Promise.all([
      incidents.search({}, { limit: 50 }),
      incidents.search({}, { limit: 50 }),
    ])

    expect(pages.map(({ items }) => items.length)).toEqual([NINE.length, NINE.length])
    expect(routesOf().filter((route) => route === SEARCH)).toHaveLength(1)
  })

  test("read the eight versions of a page by their keys and search for none", async () => {
    const eight = NINE.slice(0, FewAtOnce.READS)
    const { routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(eight)) },
      ...eight.map((version) => ({
        route: `GET /process-definitions/${version.key}`,
        answer: rowOf(version),
      })),
    ])

    const { items } = await incidents.search({}, { limit: 50 })

    expect(items).toHaveLength(FewAtOnce.READS)
    expect(routesOf().filter((route) => route.startsWith("GET"))).toHaveLength(FewAtOnce.READS)
  })
})

describe("the walk through the versions of their processes", () => {
  const MANY = versionsOf("order", 600)
  const newest = MANY.slice(-9)
  const oldest = MANY.slice(0, 9)

  test("stops at the page that holds every version it seeks", async () => {
    const { camunda, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(newest)) },
      { route: SEARCH, answer: clusterOf(MANY) },
    ])

    expect((await incidents.search({}, { limit: 50 })).items).toHaveLength(9)
    expect(camunda.bodiesOf(SEARCH)).toHaveLength(1)
  })

  test("reads on while a page found more versions than it cost, and reads the rest by key", async () => {
    const sought = [...newest.slice(0, 2), ...oldest.slice(0, 7)]
    const { camunda, routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(sought)) },
      { route: SEARCH, answer: clusterOf(MANY) },
    ])

    expect((await incidents.search({}, { limit: 50 })).items).toHaveLength(9)
    expect(camunda.bodiesOf(SEARCH)).toEqual([
      expect.objectContaining({ page: { limit: 500 } }),
      expect.objectContaining({ page: { limit: 500, after: "500" } }),
    ])
    expect(routesOf().filter((route) => route.startsWith("GET"))).toEqual([])
  })

  test("stops after a page that found no more versions than it cost, and reads the rest by key", async () => {
    const sought = [newest[0]!, ...oldest.slice(0, 8)]
    const { camunda, routesOf, incidents } = searchWith([
      { route: "POST /incidents/search", answer: page(incidentsOn(sought)) },
      { route: SEARCH, answer: clusterOf(MANY) },
      ...oldest.slice(0, 8).map((version) => ({
        route: `GET /process-definitions/${version.key}`,
        answer: rowOf(version),
      })),
    ])

    const { items } = await incidents.search({}, { limit: 50 })

    expect(items.map((item) => item.definition.version)).toEqual(
      sought.map(({ version }) => version),
    )
    expect(camunda.bodiesOf(SEARCH)).toHaveLength(1)
    expect(routesOf().filter((route) => route.startsWith("GET"))).toHaveLength(8)
  })
})
