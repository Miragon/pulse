import { PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import {
  clientWith,
  pagedByCursor,
  problem,
  type RestRoute,
  searchOf,
} from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

function searchWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, incidents: new IncidentSearch(client, new DefinitionRefsCache(client)) }
}

const ROWS = [
  incident("7"),
  incident("8", { processDefinitionKey: "404", tenantId: "north" }),
  incident("9"),
]

const VERSIONS: readonly RestRoute[] = [
  { route: "GET /process-definitions/100", answer: definition("100", "order", 4) },
  { route: "GET /process-definitions/404", answer: problem(404, "NOT_FOUND", "gone") },
]

describe("a page of the scan of a cluster's open incidents", () => {
  test("keeps an incident of a version the cluster no longer answers apart, by its own process and tenant", async () => {
    const { incidents } = searchWith([
      { route: "POST /incidents/search", answer: pagedByCursor(ROWS) },
      ...VERSIONS,
    ])

    const scanned = await incidents.scan({}, { limit: 2 })

    expect(scanned.items.map(({ id }) => id)).toEqual(["7"])
    expect(scanned.gone).toEqual([
      {
        id: "8",
        instanceId: "200",
        definition: { id: "404", bpmnProcessId: "order", tenantId: "north" },
        elementId: "Charge",
        type: "JOB_NO_RETRIES",
        message: "Card expired",
        createdAt: "2026-11-05T10:00:00.000Z",
      },
    ])
    expect(scanned.next).toBe(PageCursor("2:2"))
  })

  test("reads the next page after the cursor, its rows counted on, and ends with the last", async () => {
    const { camunda, incidents } = searchWith([
      { route: "POST /incidents/search", answer: pagedByCursor(ROWS) },
      VERSIONS[0]!,
    ])

    const scanned = await incidents.scan({}, { limit: 2, after: PageCursor("2:2") })

    expect(scanned).toEqual({ items: [expect.objectContaining({ id: "9" })], gone: [] })
    expect(
      camunda.bodiesOf("POST /incidents/search").map((body) => searchOf(JSON.stringify(body)).page),
    ).toEqual([{ limit: 2, after: "2" }])
  })

  test("asks nothing for a filter no cluster answers", async () => {
    const { camunda, incidents } = searchWith([])

    expect(await incidents.scan({ type: "not a word" }, { limit: 2 })).toEqual({
      items: [],
      gone: [],
    })
    expect(camunda.requests).toEqual([])
  })
})
