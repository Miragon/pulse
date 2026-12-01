import { TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakePort, type Route } from "../testing/fake-port.js"
import {
  idsOf,
  incidentsOf,
  ORDER_1,
  rootIncident,
  secondsBefore,
} from "../testing/incident-search.test-support.js"
import { DefinitionReader } from "./definition-reader.js"
import { IncidentSearch } from "./incident-search.js"

const NORTH_ORDER = { id: "order:2:n", key: "order", version: 1, tenantId: "north" }
const NORTH = TenantId("north")

function searchOver(incidents: Route) {
  const port = fakePort({
    getIncidents: incidents,
    getProcessDefinitions: ({ query }) => {
      const ids = (query.processDefinitionIdIn ?? "").split(",")
      return [ORDER_1, NORTH_ORDER].filter((definition) => ids.includes(definition.id))
    },
  })
  return { port, search: new IncidentSearch(port, new DefinitionReader(port)) }
}

function northIncident(id: string, seconds: number) {
  return {
    ...rootIncident(id, secondsBefore(seconds)),
    processDefinitionId: NORTH_ORDER.id,
    tenantId: "north",
  }
}

const NORTH_FIRST = [
  ...[0, 1, 2, 3, 4].map((seconds) => northIncident(`north-${String(seconds)}`, seconds)),
  rootIncident("none-5", secondsBefore(5)),
  rootIncident("none-6", secondsBefore(6)),
  rootIncident("none-7", secondsBefore(7)),
]

describe("IncidentSearch with a tenant", () => {
  it("asks the engine for one tenant's incidents and keeps those of its versions alone", async () => {
    const { port, search } = searchOver(incidentsOf(NORTH_FIRST))

    const page = await search.search({ tenantId: NORTH }, { limit: 2 })

    expect(idsOf(page)).toStrictEqual(["north-0", "north-1"])
    expect(port.calls[0]?.input.query.tenantIdIn).toBe("north")
    const all = await search.search({ tenantId: NORTH }, { limit: 50 })
    expect(idsOf(all)).toStrictEqual(["north-0", "north-1", "north-2", "north-3", "north-4"])
  })

  it("keeps the incidents of no tenant by their versions and fills the page from further windows", async () => {
    const { port, search } = searchOver(incidentsOf(NORTH_FIRST))

    const page = await search.search({ tenantId: null }, { limit: 2 })

    expect(idsOf(page)).toStrictEqual(["none-5", "none-6"])
    expect(page.next).toBeDefined()
    const query = port.calls.find((call) => call.operationId === "getIncidents")?.input.query
    expect(query).not.toHaveProperty("tenantIdIn")
    expect(query).not.toHaveProperty("withoutTenantId")
  })

  it("sends no tenant and drops no incident where the filter names none", async () => {
    const { port, search } = searchOver(incidentsOf(NORTH_FIRST))

    const page = await search.search({}, { limit: 3 })

    expect(idsOf(page)).toStrictEqual(["north-0", "north-1", "north-2"])
    const sent = Object.entries(port.calls[0]?.input.query ?? {}).filter(([, value]) => value)
    expect(sent.map(([key]) => key)).toStrictEqual([
      "sortBy",
      "sortOrder",
      "firstResult",
      "maxResults",
    ])
  })
})
