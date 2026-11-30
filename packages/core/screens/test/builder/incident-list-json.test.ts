import {
  DefinitionId,
  ElementId,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  PageCursor,
  TenantId,
  type Incident,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { IncidentList, ScreenJson } from "../../src/builder/index.js"
import { Processes } from "./support/processes.js"
import { ScreenWorld } from "./support/world.js"

const INCIDENT: Incident = {
  id: IncidentId("inc-1"),
  instanceId: InstanceId("i-1"),
  definition: Processes.definition(2, "Order"),
  elementId: ElementId("Charge"),
  type: "failedJob",
  message: "Payment refused",
  createdAt: IsoTimestamp("2026-11-19T08:30:00.000Z"),
}

function json(
  items: readonly Incident[],
  changes: Partial<Parameters<typeof IncidentList.of>[0]> = {},
) {
  return ScreenJson.incidentList(
    IncidentList.of({
      engine: "prod-a",
      asOf: Processes.AS_OF,
      page: { items },
      definitions: undefined,
      ...changes,
    }),
  )
}

describe("the incident list's JSON form", () => {
  test("holds the whole engine's list in its order of keys, its processes and their sum", () => {
    const data = json([INCIDENT], {
      definitions: [ScreenWorld.summary("order", { running: 4, withIncident: 1, incidents: 1 })],
    })

    expect(Object.keys(data)).toStrictEqual([
      "engine",
      "asOf",
      "processes",
      "totals",
      "rows",
      "next",
    ])
    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-11-19T09:00:00.000Z",
      processes: [
        {
          bpmnProcessId: "order",
          latestVersion: 4,
          running: 4,
          withIncident: 1,
          incidents: 1,
        },
      ],
      totals: { processes: 1, incidents: 1 },
      rows: [
        {
          id: "inc-1",
          instanceId: "i-1",
          definition: { id: "order:2", bpmnProcessId: "order", version: 2, name: "Order" },
          elementId: "Charge",
          type: "failedJob",
          message: "Payment refused",
          createdAt: "2026-11-19T08:30:00.000Z",
        },
      ],
      next: null,
    })
  })

  test("names a version's list by its id after the time, without processes, and a later page's cursor", () => {
    const data = json([], {
      definitionId: DefinitionId("order:2"),
      page: { items: [], next: PageCursor("50"), part: true },
    })

    expect(Object.keys(data)).toStrictEqual([
      "engine",
      "asOf",
      "definitionId",
      "processes",
      "totals",
      "rows",
      "next",
      "part",
    ])
    expect(data).toMatchObject({
      definitionId: "order:2",
      processes: null,
      totals: null,
      next: "50",
      part: true,
    })
  })

  test("keeps a row's retries, job and tenant where the engine gives them, and a lower bound's flag", () => {
    const tenant = { ...INCIDENT.definition, tenantId: TenantId("eu") }
    const data = json(
      [
        { ...INCIDENT, definition: tenant, retriesLeft: 0, job: { id: "job-1", type: "charge" } },
        { ...INCIDENT, id: IncidentId("inc-2"), job: { id: "job-2" } },
      ],
      {
        definitions: [
          ScreenWorld.summary("order", {
            running: 20_000,
            withIncident: 12_000,
            incidents: 10_000,
            incidentsAtLeast: true,
          }),
        ],
      },
    )

    expect(data.rows[0]).toMatchObject({
      definition: { tenantId: "eu" },
      retriesLeft: 0,
      job: { id: "job-1", type: "charge" },
    })
    expect(data.rows[1]?.job).toStrictEqual({ id: "job-2" })
    expect(data.rows[1]).not.toHaveProperty("retriesLeft")
    expect(data.processes?.[0]).toMatchObject({ incidents: 10_000, incidentsAtLeast: true })
    expect(data.totals).toStrictEqual({ processes: 1, incidents: 10_000, incidentsAtLeast: true })
  })

  test("survives JSON as it is", () => {
    const data = json([{ ...INCIDENT, retriesLeft: 2 }], {
      definitions: [ScreenWorld.summary("order", { running: 1, withIncident: 1, incidents: 1 })],
    })

    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
  })
})
