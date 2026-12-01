import { BpmnProcessId, IsoTimestamp } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { incidentsOf, ROOT, searchOver } from "../testing/incident-search.test-support.js"

describe("IncidentSearch with a time window", () => {
  it("asks for the incidents raised from a millisecond before the after bound up to the before bound, both of which the engine holds exclusive", async () => {
    const { port, search } = searchOver(incidentsOf([ROOT]))

    const page = await search.search(
      {
        bpmnProcessId: BpmnProcessId("order"),
        createdAfter: IsoTimestamp("2026-10-21T18:44:04.554Z"),
        createdBefore: IsoTimestamp("2026-10-21T20:44:04.555+02:00"),
      },
      { limit: 50 },
    )

    expect(page.items.map((incident) => incident.id)).toStrictEqual(["inc-1"])
    expect(port.calls[0]?.input.query).toMatchObject({
      processDefinitionKeyIn: "order",
      incidentTimestampAfter: "2026-10-21T18:44:04.553+0000",
      incidentTimestampBefore: "2026-10-21T18:44:04.555+0000",
      sortBy: "incidentTimestamp",
      sortOrder: "desc",
    })
  })

  it("asks by no bound the window does not have", async () => {
    const { port, search } = searchOver(incidentsOf([ROOT]))

    await search.search({ createdBefore: IsoTimestamp("2026-10-22T00:00:00Z") }, { limit: 50 })

    expect(port.calls[0]?.input.query.incidentTimestampAfter).toBeUndefined()
    expect(port.calls[0]?.input.query.incidentTimestampBefore).toBe("2026-10-22T00:00:00.000+0000")
  })
})
