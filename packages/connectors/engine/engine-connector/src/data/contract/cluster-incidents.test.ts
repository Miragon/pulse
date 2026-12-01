/**
 * The cockpit's incidents of a Camunda 8 cluster (#767, slice C2): the incidents feed and
 * `engine_open_cockpit`'s incidents over the engine contract's runtime of a cluster (the kit's
 * fake world, patched per case). Its cards and their sum are the model's incident list's
 * processes and totals (`engine_get_screen` `incidents`, the same `IncidentList` over the same
 * list of processes, D2); its breakdown per element and type is the cluster's scan's, complete
 * only where a card's count is exact and the scan holds as many; a process key narrows the cards,
 * an incident type is refused, since a cluster counts no incident by type. Where the cluster lists
 * no process to the server and its scan holds no incident, it counts none (null), never a 0.
 */

import { describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  type DefinitionSummary,
  ElementId,
  type IncidentFilter,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { clusterIncident, searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import { UNJUDGED_INCIDENTS } from "../../widgets/cluster-unjudged.test-support.js"

/** The kit's world, its processes as `definitions` answers them, `patch` over it. */
const listing = (
  definitions: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[],
  patch: Partial<ProcessRuntime> = {},
) =>
  worldRuntime({
    listDefinitions: () => worldRuntime().listDefinitions().then(definitions),
    ...patch,
  })

type Card = Record<string, unknown> & { activities: Array<Record<string, unknown>> }

describe("the incidents of a Camunda 8 cluster", () => {
  it("cards its processes with open incidents as the model's incident list counts them", async () => {
    const server = clusterServer(() => worldRuntime())
    const [incidents, screen] = await Promise.all([
      server.call(ENGINE_INCIDENTS_DATA),
      server.call(ENGINE_GET_SCREEN, { screen: "incidents" }),
    ])
    const totals = (screen.data as { totals: Record<string, unknown> }).totals
    expect(incidents).toMatchObject({
      totalCount: totals.incidents,
      processCount: totals.processes,
      affectedActivityCount: 2,
      engineId: "c8",
      engineVendor: "Camunda 8",
      filters: {},
    })
    expect(incidents).not.toHaveProperty("totalCountAtLeast")
    const cards = incidents.processes as Card[]
    expect(
      cards.map(({ processDefinitionKey, incidentCount }) => [processDefinitionKey, incidentCount]),
    ).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
    ])
    // Each card holds its one incident: its breakdown is complete, its first seen known.
    for (const card of cards) {
      expect(card).toMatchObject({
        scannedIncidentCount: 1,
        affectedActivityCount: 1,
        cockpitUrl: null,
      })
      expect(card.activities).toHaveLength(1)
      expect(card.activities[0]?.firstSeen).toBe(card.activities[0]?.latestIncident)
    }
  })

  it("says a card's count that stopped as a lower bound, and leaves its breakdown partial", async () => {
    const search = searchOf(3)
    const capped = listing(
      (all) =>
        all.map((process) =>
          process.latest.bpmnProcessId === "pulse-order"
            ? { ...process, incidents: 10_000, incidentsAtLeast: true as const }
            : process,
        ),
      { searchIncidents: (_, page) => search(page) },
    )
    const incidents = await clusterServer(() => capped).call(ENGINE_INCIDENTS_DATA)
    expect(incidents).toMatchObject({ totalCount: 10_001, totalCountAtLeast: true })
    expect(incidents.affectedActivityCount).toBeNull()
    const [order] = incidents.processes as Card[]
    expect(order).toMatchObject({
      processDefinitionKey: "pulse-order",
      incidentCount: 10_000,
      incidentCountAtLeast: true,
      scannedIncidentCount: 3,
      affectedActivityCount: null,
      latestIncident: clusterIncident(0).createdAt,
    })
    expect(order?.activities).toEqual([
      expect.objectContaining({
        activityId: "chargePayment",
        incidentType: "JOB_NO_RETRIES",
        scannedIncidentCount: 3,
        firstSeen: null,
        latestIncident: clusterIncident(0).createdAt,
      }),
    ])
  })

  it("narrows its cards to a process key, and refuses an incident type it cannot count", async () => {
    const server = clusterServer(() => worldRuntime())
    const order = await server.call(ENGINE_INCIDENTS_DATA, { processDefinitionKey: "pulse-label" })
    expect(
      (order.processes as Card[]).map(({ processDefinitionKey }) => processDefinitionKey),
    ).toEqual(["pulse-label"])
    expect(order).toMatchObject({ totalCount: 1, filters: { processDefinitionKey: "pulse-label" } })
    const tool = clusterServer(() => worldRuntime())
    await expect(
      tool.call(ENGINE_INCIDENTS_DATA, { incidentType: "JOB_NO_RETRIES" }),
    ).rejects.toThrow(
      /\[unsupported\] Engine .*c8.* is a Camunda 8 cluster, which counts no incident by type/,
    )
  })

  // The list and the scan stand on floors of their own, and a cluster's searches lag: the scan may
  // hold an incident of a process the list counts none of, or does not list yet.
  it("counts a process at least its scanned incidents, a process the list lacks too, as the overview does", async () => {
    const world = worldRuntime()
    const [definitions, { items }] = await Promise.all([
      world.listDefinitions(),
      world.searchIncidents({}, { limit: 100 }),
    ])
    const dispatch = definitions.find(({ latest }) => latest.bpmnProcessId === "pulse-dispatch")
    const fresh = {
      id: DefinitionId("2251799813690001"),
      bpmnProcessId: BpmnProcessId("pulse-new"),
      tenantId: null,
      version: 2,
    }
    const scanned = [
      { ...clusterIncident(0), definition: dispatch!.latest, elementId: ElementId("ship") },
      { ...clusterIncident(1), definition: fresh, elementId: ElementId("pack") },
      ...items,
    ]
    const server = clusterServer(() =>
      worldRuntime({ searchIncidents: () => Promise.resolve({ items: scanned }) }),
    )
    const [incidents, health] = await Promise.all([
      server.call(ENGINE_INCIDENTS_DATA),
      server.call(ENGINE_HEALTH_DATA),
    ])
    const summary = health.summary as Record<string, unknown>
    expect(summary).toMatchObject({ totalIncidents: 4, atLeast: ["totalIncidents"] })
    expect(incidents).toMatchObject({
      totalCount: summary.totalIncidents,
      totalCountAtLeast: true,
      processCount: summary.affectedDefinitions,
    })
    const cards = incidents.processes as Card[]
    const card = (key: string) => cards.find((one) => one.processDefinitionKey === key)
    expect(cards).toHaveLength(4)
    expect(card("pulse-dispatch")).toMatchObject({
      incidentCount: 1,
      incidentCountAtLeast: true,
      runningInstances: 1,
      affectedActivityCount: null,
    })
    // Not listed yet: its newest version scanned, its running instances unknown, never 0.
    expect(card("pulse-new")).toMatchObject({
      latestVersion: 2,
      runningInstances: null,
      incidentCount: 1,
      incidentCountAtLeast: true,
      scannedIncidentCount: 1,
    })
    expect(card("pulse-order")).not.toHaveProperty("incidentCountAtLeast")
  })

  it("reads a process key's breakdown from a scan of that key alone, past a busy other process", async () => {
    const label = await worldRuntime().searchIncidents(
      { bpmnProcessId: BpmnProcessId("pulse-label") },
      { limit: 100 },
    )
    const busy = searchOf(1_200)
    const searchIncidents = vi.fn((filter: IncidentFilter, page: PageRequest) =>
      filter.bpmnProcessId === "pulse-label" ? Promise.resolve(label) : busy(page),
    )
    const server = clusterServer(() => worldRuntime({ searchIncidents }))
    const scoped = await server.call(ENGINE_INCIDENTS_DATA, { processDefinitionKey: "pulse-label" })
    const [card] = scoped.processes as Card[]
    expect(card).toMatchObject({
      processDefinitionKey: "pulse-label",
      incidentCount: 1,
      scannedIncidentCount: 1,
      affectedActivityCount: 1,
    })
    expect(card?.activities).toHaveLength(1)
    expect(searchIncidents).not.toHaveBeenCalledWith({}, expect.anything())
  })

  // None deployed, or a client without read rights, which gets empty lists, not an error.
  it("counts nothing where the cluster lists no process and its scan holds no incident", async () => {
    const empty = listing(() => [], { searchIncidents: () => Promise.resolve({ items: [] }) })
    const server = clusterServer(() => empty)
    // What the views' tests render (cluster-unjudged.test-support.ts): every count null, never 0.
    const incidents = await server.call(ENGINE_INCIDENTS_DATA)
    expect(incidents).toEqual({ ...UNJUDGED_INCIDENTS, fetchedAt: incidents.fetchedAt })
    // A key is not called not deployed: the empty list says nothing of it either.
    const keyed = await server.call(ENGINE_INCIDENTS_DATA, { processDefinitionKey: "pulse-order" })
    expect(keyed).toEqual({
      ...UNJUDGED_INCIDENTS,
      filters: { processDefinitionKey: "pulse-order" },
      fetchedAt: keyed.fetchedAt,
    })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "incidents" })
    expect(facts).toMatchObject({
      openRootIncidents: null,
      processCount: null,
      affectedActivityCount: null,
    })
    expect(facts).not.toHaveProperty("openRootIncidentsAtLeast")
  })

  it("cards the scanned incidents as lower bounds where the list is empty and the scan holds some", async () => {
    const lagging = listing(() => [])
    const incidents = await clusterServer(() => lagging).call(ENGINE_INCIDENTS_DATA)
    expect(incidents).toMatchObject({ totalCount: 2, totalCountAtLeast: true, processCount: 2 })
    expect(
      (incidents.processes as Card[]).map(({ processDefinitionKey, runningInstances }) => [
        processDefinitionKey,
        runningInstances,
      ]),
    ).toEqual([
      ["pulse-order", null],
      ["pulse-label", null],
    ])
  })

  it("is engine_open_cockpit's incidents view, with its facts for the model", async () => {
    const server = clusterServer(() => worldRuntime())
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "incidents" })
    expect(facts).toMatchObject({
      engine: "c8",
      view: "incidents",
      openRootIncidents: 2,
      processCount: 2,
      affectedActivityCount: 2,
    })
    expect(facts).not.toHaveProperty("openRootIncidentsAtLeast")
  })
})
