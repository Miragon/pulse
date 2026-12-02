/**
 * The incidents per activity of a Camunda 8 cluster's process (#767, slice C7): the process feed's
 * groups and an activity's rows (`engine_activity_incidents_data`) over the engine contract's
 * runtime of a cluster (the kit's fake world, patched per case). A group counts the incidents raised
 * at its element as `engine_activity_counts` counts them, never a called instance's at a call
 * activity (D2); a container the cluster left undivided counts its own as its group's first page
 * counts them (C6's filters): its rows where the page is whole, never the contract's count beside
 * whole rows, else that count, a lower bound where the cluster stopped or its count lags behind
 * the page, no group where it raised none, kept 30 s per engine; its rows are the incidents raised
 * there, newest first, offering no remedy.
 */

import { describe, expect, it, vi } from "vitest"
import {
  type DefinitionId,
  ElementId,
  type Incident,
  type IncidentFilter,
  type Page,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT } from "@miragon/pulse-engine-core/testing"
import { searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ActivityIncidentsData, ProcessIncidentsData } from "../../view-models.js"

/** The process feed of `key` on a cluster whose runtime `runtime` builds. */
async function processOf(runtime: () => ProcessRuntime, key: string) {
  const data = await clusterServer(runtime).call(ENGINE_PROCESS_INCIDENTS_DATA, {
    processDefinitionKey: key,
  })
  return data as unknown as ProcessIncidentsData
}

/** The world with every container holding incidents left undivided, `patch` over its runtime. */
function undividedWorld(patch: Partial<ProcessRuntime> = {}) {
  const world = worldRuntime()
  const undivided = (id: DefinitionId) =>
    world.getElementStatistics(id).then((rows) =>
      rows.map((one) =>
        one.incidents + one.incidentsInCalledInstances > 0
          ? {
              ...one,
              incidents: one.incidents + one.incidentsInCalledInstances,
              incidentsInCalledInstances: 0,
              undivided: true as const,
            }
          : one,
      ),
    )
  return () => worldRuntime({ getElementStatistics: undivided, ...patch })
}

/** The shipping label's call activity, a container the world's dispatch holds incidents in. */
const CONTAINER = { bpmnProcessId: "pulse-dispatch", elementId: WORLD_ELEMENT.printShippingLabel }

/** A search that pages `answer` for the incidents raised at the container, the world's elsewhere. */
function containerSearch(answer: (page: PageRequest) => Promise<Page<Incident>>) {
  const world = worldRuntime()
  return vi.fn((filter: IncidentFilter, page: PageRequest) =>
    filter.elementId === CONTAINER.elementId ? answer(page) : world.searchIncidents(filter, page),
  )
}

describe("the incidents per activity of a Camunda 8 cluster's process", () => {
  it("groups the incidents raised at each element as engine_activity_counts counts them", async () => {
    const server = clusterServer(() => worldRuntime())
    const [data, counts] = await Promise.all([
      server.call(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: "pulse-order" }),
      server.call(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: "pulse-order" }),
    ])
    const raised = (counts.activities as Array<{ activityId: string; incidents: number }>)
      .filter(({ incidents }) => incidents > 0)
      .map(({ activityId, incidents }) => [activityId, incidents])
    const process = data as unknown as ProcessIncidentsData
    expect(process.activities?.map((a) => [a.activityId, a.incidentCount])).toEqual(raised)
    expect(process.activities).toEqual([
      expect.objectContaining({
        activityId: WORLD_ELEMENT.chargePayment,
        representativeMessage: expect.any(String) as unknown,
        latestIncident: expect.any(String) as unknown,
      }),
    ])
    // The scan holds the group's one incident: its first is its newest.
    expect(process.activities?.[0]?.firstSeen).toBe(process.activities?.[0]?.latestIncident)
    expect(process).toMatchObject({ affectedActivityCount: 1, affectedDiagramActivityCount: 1 })
  })

  it("counts no called instance's incident at a call activity: it counts in the called process", async () => {
    const [dispatch, label] = await Promise.all([
      processOf(() => worldRuntime(), "pulse-dispatch"),
      processOf(() => worldRuntime(), "pulse-label"),
    ])
    expect(dispatch.activities).toEqual([])
    expect(dispatch.affectedActivityCount).toBe(0)
    expect(label.activities?.map((a) => [a.activityId, a.incidentCount])).toEqual([
      [WORLD_ELEMENT.renderLabel, 1],
    ])
  })

  it("counts an undivided container's own as its rows: no group where it raised none", async () => {
    const search = containerSearch(() => Promise.resolve({ items: [] }))
    // The contract's count says one more (an incident of a version the cluster no longer answers,
    // unknown A1): beside whole rows it is never asked, so the group's count is its rows.
    const count = vi.fn(() => Promise.resolve({ count: 1 }))
    const data = await processOf(
      undividedWorld({ searchIncidents: search, countIncidents: count }),
      "pulse-dispatch",
    )
    expect(search).toHaveBeenCalledWith(
      { ...CONTAINER, elementId: ElementId(CONTAINER.elementId), tenantId: null },
      { limit: 10 },
    )
    expect(count).not.toHaveBeenCalled()
    expect(data.activities).toEqual([])
    expect(data).toMatchObject({ affectedActivityCount: 0, affectedDiagramActivityCount: 0 })
  })

  it.each([
    ["the cluster stopped counting", { count: 10_000, atLeast: true as const }, 10_000],
    ["its count lags behind the page", { count: 10 }, 11],
  ])(
    "counts a cut first page by the contract, a lower bound where %s",
    async (_, counted, shown) => {
      const data = await processOf(
        undividedWorld({
          searchIncidents: containerSearch(searchOf(25)),
          countIncidents: () => Promise.resolve(counted),
        }),
        "pulse-dispatch",
      )
      expect(data.activities).toEqual([
        expect.objectContaining({
          activityId: WORLD_ELEMENT.printShippingLabel,
          incidentCount: shown,
          incidentCountAtLeast: true,
          firstSeen: null,
        }),
      ])
    },
  )

  it("keeps a container's own count 30 s per engine: a second open reads it no more", async () => {
    const search = containerSearch(searchOf(3))
    const server = clusterServer(undividedWorld({ searchIncidents: search }))
    const args = { processDefinitionKey: "pulse-dispatch" }
    await server.call(ENGINE_PROCESS_INCIDENTS_DATA, args)
    const again = (await server.call(
      ENGINE_PROCESS_INCIDENTS_DATA,
      args,
    )) as unknown as ProcessIncidentsData
    const atContainer = search.mock.calls.filter(([filter]) => filter.elementId !== undefined)
    expect(atContainer).toHaveLength(1)
    expect(again.activities?.map((a) => [a.activityId, a.incidentCount])).toEqual([
      [WORLD_ELEMENT.printShippingLabel, 3],
    ])
  })

  it("groups nothing where a container's count fails, and keeps C4's unknown affected activities", async () => {
    const data = await processOf(
      undividedWorld({
        searchIncidents: containerSearch(() => Promise.reject(new Error("search refused"))),
      }),
      "pulse-dispatch",
    )
    expect(data.activities).toBeNull()
    expect(data.affectedActivityCount).toBeNull()
  })
})

describe("an activity's incidents on a Camunda 8 cluster", () => {
  it("lists the incidents raised at the element, offering no remedy and linking nowhere", async () => {
    const data = (await clusterServer(() => worldRuntime()).call(ENGINE_ACTIVITY_INCIDENTS_DATA, {
      processDefinitionKey: "pulse-order",
      activityId: WORLD_ELEMENT.chargePayment,
    })) as unknown as ActivityIncidentsData
    expect(data).toMatchObject({
      processDefinitionKey: "pulse-order",
      activityId: WORLD_ELEMENT.chargePayment,
      totalCount: 1,
      next: null,
      engineId: "c8",
    })
    expect(data.incidents).toEqual([
      expect.objectContaining({
        activityId: WORLD_ELEMENT.chargePayment,
        incidentType: "failedTask",
        recovery: null,
        cockpitInstanceUrl: null,
      }),
    ])
  })

  it("counts a first page with more by the contract, a lower bound where the cluster stopped", async () => {
    const search = searchOf(25)
    const count = vi.fn(() => Promise.resolve({ count: 10_000, atLeast: true as const }))
    const runtime = () =>
      worldRuntime({
        searchIncidents: (_: IncidentFilter, page: PageRequest) => search(page),
        countIncidents: count,
      })
    const server = clusterServer(runtime)
    const args = { processDefinitionKey: "pulse-order", activityId: "chargePayment" }
    const first = (await server.call(
      ENGINE_ACTIVITY_INCIDENTS_DATA,
      args,
    )) as unknown as ActivityIncidentsData
    expect(first).toMatchObject({ totalCount: 10_000, totalCountAtLeast: true, next: "10" })
    expect(first.incidents).toHaveLength(10)
    const later = (await server.call(ENGINE_ACTIVITY_INCIDENTS_DATA, {
      ...args,
      after: first.next,
    })) as unknown as ActivityIncidentsData
    expect(later).toMatchObject({ totalCount: null, next: "20" })
    expect(count).toHaveBeenCalledOnce()
  })

  it("says a count lagging behind a cut first page as the page's lower bound, never made up", async () => {
    const search = searchOf(25)
    const data = (await clusterServer(() =>
      worldRuntime({
        searchIncidents: (_: IncidentFilter, page: PageRequest) => search(page),
        // A moment of the export later: one incident resolved between the search and the count.
        countIncidents: () => Promise.resolve({ count: 10 }),
      }),
    ).call(ENGINE_ACTIVITY_INCIDENTS_DATA, {
      processDefinitionKey: "pulse-order",
      activityId: "chargePayment",
    })) as unknown as ActivityIncidentsData
    expect(data).toMatchObject({ totalCount: 11, totalCountAtLeast: true, next: "10" })
    expect(data.incidents).toHaveLength(10)
  })

  it("refuses a process the cluster has no version of, never a page of zeros", async () => {
    const tool = clusterServer(() => worldRuntime())
    await expect(
      tool.call(ENGINE_ACTIVITY_INCIDENTS_DATA, {
        processDefinitionKey: "pulse-unknown",
        activityId: "chargePayment",
      }),
    ).rejects.toThrow(/UNKNOWN_PROCESS|has no version/)
  })
})
