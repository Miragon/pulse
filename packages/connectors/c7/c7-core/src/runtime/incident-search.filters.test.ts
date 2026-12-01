import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import type { Route } from "../testing/fake-port.js"
import {
  idsOf,
  incidentsOf,
  ORDER_1,
  ROOT,
  rootIncident,
  searchOver,
  secondsBefore,
} from "../testing/incident-search.test-support.js"

const queriesOf = (port: ReturnType<typeof searchOver>["port"]) =>
  port.calls.filter((call) => call.operationId === "getIncidents").map((call) => call.input.query)

/** The rows the engine holds at each activity id, every one of them at no activity asked. */
function byActivity(rows: readonly { readonly activityId?: string }[]): Route {
  return (input) =>
    incidentsOf(
      rows.filter(
        (row) => input.query.activityId === undefined || row.activityId === input.query.activityId,
      ),
    )(input)
}

describe("IncidentSearch.search by type", () => {
  it("asks for the engine's incidentType after the ids, the keys of a filter without one unchanged", async () => {
    const { port, search } = searchOver(() => [ROOT])

    const page = await search.search(
      { instanceId: InstanceId("p1"), type: "failedJob" },
      { limit: 5 },
    )

    expect(idsOf(page)).toStrictEqual(["inc-1"])
    const [query] = queriesOf(port)
    expect(Object.keys(query ?? {})).toStrictEqual([
      "processDefinitionId",
      "processDefinitionKeyIn",
      "processInstanceId",
      "incidentType",
      "sortBy",
      "sortOrder",
      "firstResult",
      "maxResults",
    ])
    expect(query).toMatchObject({ processInstanceId: "p1", incidentType: "failedJob" })
  })

  it("takes the type as the engine names it, a custom type too", async () => {
    const { port, search } = searchOver(() => [])

    await search.search({ type: "invoice mismatch" }, { limit: 5 })

    expect(queriesOf(port)[0]?.incidentType).toBe("invoice mismatch")
  })
})

describe("IncidentSearch.search by element", () => {
  it("lists the element's incidents and its body's on the diagram's element, each row its own", async () => {
    const atBody = {
      ...rootIncident("inc-body", secondsBefore(1)),
      activityId: `${ROOT.activityId}#multiInstanceBody`,
    }
    const elsewhere = { ...rootIncident("inc-other"), activityId: "Activity_Other" }
    const { port, search } = searchOver(byActivity([ROOT, atBody, elsewhere]))

    const page = await search.searchWithRows(
      { bpmnProcessId: BpmnProcessId("order"), elementId: ElementId(ROOT.activityId) },
      { limit: 5 },
    )

    expect(page.items.map(({ incident }) => [incident.id, incident.elementId])).toStrictEqual([
      ["inc-1", ROOT.activityId],
      ["inc-body", ROOT.activityId],
    ])
    expect(page.items.map(({ row }) => row.activityId)).toStrictEqual([
      ROOT.activityId,
      atBody.activityId,
    ])
    expect(page.next).toBeUndefined()
    expect(
      queriesOf(port).map((query) => [query.activityId, query.processDefinitionKeyIn]),
    ).toEqual([
      [ROOT.activityId, "order"],
      [atBody.activityId, "order"],
    ])
  })

  it("keeps a filter's type and window at the element and at its body", async () => {
    const { port, search } = searchOver(byActivity([ROOT]))

    await search.search(
      {
        elementId: ElementId(ROOT.activityId),
        type: "failedJob",
        createdAfter: IsoTimestamp("2026-10-21T18:00:00.000Z"),
      },
      { limit: 5 },
    )

    const asked = queriesOf(port).map((query) => [query.incidentType, query.incidentTimestampAfter])
    expect(asked).toStrictEqual([
      ["failedJob", "2026-10-21T17:59:59.999+0000"],
      ["failedJob", "2026-10-21T17:59:59.999+0000"],
    ])
  })

  it("keeps the incidents of the tenant asked for at the element, none of another's or a copy", async () => {
    const north = { ...ORDER_1, id: "order:1:north", tenantId: "north" }
    const ofNorth = { ...rootIncident("inc-north"), processDefinitionId: north.id }
    const copy = { ...rootIncident("inc-copy"), rootCauseIncidentId: "inc-called" }
    const { port, search } = searchOver(byActivity([copy, ROOT, ofNorth]), [north])

    const ofNone = await search.search(
      { elementId: ElementId(ROOT.activityId), tenantId: null },
      { limit: 5 },
    )
    const ofTheTenant = await search.search(
      { elementId: ElementId(ROOT.activityId), tenantId: TenantId("north") },
      { limit: 5 },
    )

    expect(idsOf(ofNone)).toStrictEqual(["inc-1"])
    expect(idsOf(ofTheTenant)).toStrictEqual(["inc-north"])
    expect(queriesOf(port).map((query) => query.tenantIdIn)).toStrictEqual([
      undefined,
      undefined,
      "north",
      "north",
    ])
  })

  it("names each incident by the version it was raised in, a version both lists name read once", async () => {
    const atBody = {
      ...rootIncident("inc-body", secondsBefore(1)),
      activityId: `${ROOT.activityId}#multiInstanceBody`,
    }
    const { port, search } = searchOver(byActivity([ROOT, atBody]))

    const page = await search.search({ elementId: ElementId(ROOT.activityId) }, { limit: 5 })

    expect(page.items.map((incident) => [incident.id, incident.definition.id])).toStrictEqual([
      ["inc-1", ORDER_1.id],
      ["inc-body", ORDER_1.id],
    ])
    const versionReads = port.calls.filter((call) => call.operationId === "getProcessDefinitions")
    expect(versionReads.map((call) => call.input.query.processDefinitionIdIn)).toStrictEqual([
      ORDER_1.id,
    ])
  })
})

describe("IncidentSearch.search of a key whose letters lie beyond ASCII", () => {
  it("asks for the key and its version as they are, and names the version", async () => {
    const version = { id: "antrag_prüfen:1:d1", key: "antrag_prüfen", version: 1 }
    const row = { ...ROOT, processDefinitionId: version.id, activityId: "assess" }
    const { port, search } = searchOver(byActivity([row]), [version])

    const atKey = await search.search(
      { bpmnProcessId: BpmnProcessId(version.key), elementId: ElementId("assess") },
      { limit: 5 },
    )
    const inVersion = await search.search({ definitionId: DefinitionId(version.id) }, { limit: 5 })

    expect(idsOf(atKey)).toStrictEqual(["inc-1"])
    expect(atKey.items[0]?.definition).toMatchObject({ id: version.id, bpmnProcessId: version.key })
    expect(idsOf(inVersion)).toStrictEqual(["inc-1"])
    expect(queriesOf(port)[0]).toMatchObject({
      processDefinitionKeyIn: version.key,
      activityId: "assess",
    })
    expect(queriesOf(port).at(-1)).toMatchObject({ processDefinitionId: version.id })
  })
})
