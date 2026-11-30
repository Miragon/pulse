import type { Page, PageRequest } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { clientWith, page, pagedByCursor, problem } from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const KNOWN = "100"
const GONE = "404"

function searchOver(definitions: readonly string[]) {
  const rows = definitions.map((definitionKey, index) =>
    incident(String(index + 1), { processDefinitionKey: definitionKey }),
  )
  const { camunda, client } = clientWith([
    { route: "POST /incidents/search", answer: pagedByCursor(rows) },
    { route: `GET /process-definitions/${KNOWN}`, answer: definition(KNOWN, "order", 4) },
    { route: `GET /process-definitions/${GONE}`, answer: problem(404, "NOT_FOUND", "missing") },
  ])
  const incidents = new IncidentSearch(client, new DefinitionRefsCache(client))
  const pages = () =>
    camunda.bodiesOf("POST /incidents/search").map((body) => (body as { page: unknown }).page)
  return { incidents, pages }
}

async function walk(incidents: IncidentSearch, limit: number): Promise<Page<unknown>[]> {
  const pages: Page<unknown>[] = []
  let request: PageRequest = { limit }
  for (;;) {
    const found = await incidents.search({}, request)
    pages.push(found)
    if (found.next === undefined) {
      return pages
    }
    request = { limit, after: found.next }
  }
}

const idsOf = (pages: readonly Page<unknown>[]) =>
  pages.map((found) => found.items.map((item) => (item as { id: string }).id))

describe("the pages of the incident search", () => {
  test("hold their limit but for the last where rows drop, refilled from the next pages by the cluster's cursor", async () => {
    const { incidents, pages } = searchOver([KNOWN, GONE, KNOWN, KNOWN, GONE, GONE, KNOWN, KNOWN])

    const found = await walk(incidents, 2)

    expect(idsOf(found)).toEqual([["1", "3"], ["4", "7"], ["8"]])
    expect(found.map((one) => one.next)).toEqual(["3:3", "7:7", undefined])
    expect(pages()).toEqual([
      { limit: 2 },
      { limit: 1, after: "2" },
      { limit: 2, after: "3" },
      { limit: 1, after: "5" },
      { limit: 1, after: "6" },
      { limit: 2, after: "7" },
    ])
  })

  test("name no next page where the rows end while a page refills", async () => {
    const { incidents, pages } = searchOver([KNOWN, GONE, GONE])

    expect(idsOf(await walk(incidents, 2))).toEqual([["1"]])
    expect(pages()).toEqual([{ limit: 2 }, { limit: 1, after: "2" }])
  })

  test("name no next page after a short page, though the cluster's total says more", async () => {
    const { camunda, client } = clientWith([
      {
        route: "POST /incidents/search",
        answer: page([incident("1", { processDefinitionKey: KNOWN })], {
          totalItems: 5,
          endCursor: "x",
        }),
      },
      { route: `GET /process-definitions/${KNOWN}`, answer: definition(KNOWN, "order", 4) },
    ])
    const incidents = new IncidentSearch(client, new DefinitionRefsCache(client))

    expect(await incidents.search({}, { limit: 2 })).toMatchObject({ items: [{ id: "1" }] })
    expect(camunda.bodiesOf("POST /incidents/search")).toHaveLength(1)
  })

  test.each([
    ["fill it from the rows that follow", 60, 50],
    ["end it where the rows end", 0, 49],
  ])(
    "hold a board's page of 50 whose 49 named rows 10 unnamed ones follow, and %s",
    async (_, after, held) => {
      const known = (count: number) => Array.from({ length: count }, () => KNOWN)
      const gone = Array.from({ length: 10 }, () => GONE)
      const { incidents, pages } = searchOver([...known(49), ...gone, ...known(after)])

      const found = await incidents.search({}, { limit: 50 })

      expect(found.items).toHaveLength(held)
      expect(found.next).toBe(after === 0 ? undefined : "60:60")
      expect(pages()).toHaveLength(after === 0 ? 10 : 11)
    },
  )

  const unnamedAmong = (count: number) =>
    searchOver([KNOWN, ...Array.from({ length: count }, () => GONE), KNOWN, KNOWN])

  test("skip 100 rows it cannot name for one page and fill it, a search for each", async () => {
    const { incidents, pages } = unnamedAmong(100)

    const found = await incidents.search({}, { limit: 2 })

    expect(idsOf([found])).toEqual([["1", "102"]])
    expect(found.next).toBe("102:102")
    expect(pages()).toHaveLength(101)
  })

  test("fail in words past 100 rows it cannot name for one page, searching no more", async () => {
    const { incidents, pages } = unnamedAmong(101)

    await expect(incidents.search({}, { limit: 2 })).rejects.toThrow(
      "The cluster lists more than 100 open incidents of versions it no longer answers before a page fills, more than Pulse skips for one page.",
    )
    expect(pages()).toHaveLength(101)
  })
})
