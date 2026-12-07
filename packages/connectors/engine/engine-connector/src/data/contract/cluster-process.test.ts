/**
 * The cockpit's process of a Camunda 8 cluster (#767, slice C4): the process feed and
 * `engine_open_cockpit`'s process over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case). Its versions and running instances are the web app's process
 * screen's, its counts per element `engine_activity_counts`' (D2) with their jobs without retries
 * (#841 J6), its open incidents the engine
 * screen's list's, at least as many as the cluster's scan of its key holds (as the overview's and
 * the incidents' rows that open it count it); what a cluster does not hold is null, never a 0.
 */

import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  DefinitionId,
  type DefinitionSummary,
  ElementId,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { createEngineRegistry } from "../../lib/engine/resolve-engine.js"
import { createPlugin } from "../../plugin.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ActivityCountsData } from "../activity-counts-data.js"
import type { ProcessIncidentsData } from "../../view-models.js"

const ORDER = "pulse-order"

/** The kit's world, its processes as `definitions` answers them, `patch` over it. */
const listing = (
  definitions: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[],
  patch: Partial<ProcessRuntime> = {},
) =>
  worldRuntime({
    listDefinitions: () => worldRuntime().listDefinitions().then(definitions),
    ...patch,
  })

/** The world's processes with pulse-order's counted as `order` says. */
const orderCounted = (order: Partial<DefinitionSummary>) =>
  listing((all) =>
    all.map((process) =>
      process.latest.bpmnProcessId === ORDER ? { ...process, ...order } : process,
    ),
  )

/** The process feed of `key` on a cluster whose runtime `runtime` builds. */
async function processOf(
  runtime: () => ProcessRuntime,
  key = ORDER,
): Promise<ProcessIncidentsData> {
  const data = await clusterServer(runtime).call(ENGINE_PROCESS_INCIDENTS_DATA, {
    processDefinitionKey: key,
  })
  return data as unknown as ProcessIncidentsData
}

/** The process feed's failure on the cluster, as its text. */
async function refusalOf(args: Record<string, unknown>): Promise<string> {
  const engines = [{ id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" as const }]
  const registry = createEngineRegistry(engines, () => expect.fail("no Camunda 7 client"), {
    contractRuntime: () => () => worldRuntime(),
  })
  const recording = recordingModuleServer()
  createPlugin({ engines, toolset: "read-only" }, registry).register(recording.server)
  const tool = recording.tool(ENGINE_PROCESS_INCIDENTS_DATA)
  const result = (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
    isError?: boolean
    content: Array<{ text?: string }>
  }
  expect(result.isError).toBe(true)
  return result.content.map(({ text }) => text ?? "").join("")
}

describe("the process of a Camunda 8 cluster", () => {
  it("is the process screen's versions and engine_activity_counts' counts per element, null what a cluster does not hold", async () => {
    const server = clusterServer(() => worldRuntime())
    const [data, screen, counts, processes] = await Promise.all([
      server.call(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: ORDER }),
      server.call(ENGINE_SCREEN_PROCESS_DATA, { process: ORDER }),
      server.call(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: ORDER }),
      server.call(ENGINE_SCREEN_PROCESSES_DATA),
    ])
    const { versions, selected } = screen as unknown as ProcessScreenData
    const { activities, decorations, definitionId, version, versionsCounted } =
      counts as unknown as ActivityCountsData
    const row = (processes.processes as Array<Record<string, unknown>>).find(
      ({ bpmnProcessId }) => bpmnProcessId === ORDER,
    )
    expect(data).toMatchObject({
      processDefinitionKey: ORDER,
      diagramVersion: selected?.version,
      diagramDefinitionId: selected?.id,
      runningInstances: versions.reduce((sum, { running }) => sum + running, 0),
      incidentCount: row?.incidents,
      // ORD-1002's charge ran out of retries: the overview's row counts the same.
      failedJobs: 1,
      siblingsWithIncidents: null,
      cockpitUrl: null,
      engineId: "c8",
      engineVendor: "Camunda 8",
    })
    expect(data).not.toHaveProperty("incidentCountAtLeast")
    expect(data).not.toHaveProperty("tenantId")
    expect(data.elements).toEqual({
      definitionId,
      version,
      versionsCounted,
      decorations,
      activities: activities.map((one) => ({
        activityId: one.activityId,
        activityName: one.name,
        inDiagram: one.inDiagram,
        running: one.running,
        incidents: one.incidents,
        incidentsInCalledInstances: one.incidentsInCalledInstances,
        failedJobs: one.failedJobs,
        openTasks: one.openTasks,
      })),
    })
    // Its elements' jobs without retries are its own, ORD-1002's at the charge (#841 J6), and its
    // open user tasks ORD-1001's and ORD-2001's at the review (U3).
    const elements = data.elements as ProcessIncidentsData["elements"]
    const charge = elements?.activities.find(({ activityId }) => activityId.includes("Charge"))
    expect(charge?.failedJobs).toBe(data.failedJobs)
    const review = elements?.activities.find(({ activityId }) => activityId.includes("Review"))
    expect(review).toMatchObject({ running: 2, openTasks: 2 })
    // The charge holds the world's incident: one group (#767 C7), one activity of the diagram's
    // affected, and of the key's.
    const groups = data.activities as ProcessIncidentsData["activities"]
    expect(groups?.map(({ activityId }) => activityId)).toEqual(["Activity_ChargePayment"])
    expect(data.affectedDiagramActivityCount).toBe(1)
    expect(data.affectedActivityCount).toBe(1)
    expect(data.totalActivityCount).toBeGreaterThan(1)
    expect(data.latestIncident).not.toBeNull()
  })

  it("counts at least the incidents the scan holds, as the incidents' card that opens it", async () => {
    const lagging = () => orderCounted({ incidents: 0, withIncident: 0 })
    const data = await processOf(lagging)
    expect(data).toMatchObject({ incidentCount: 1, incidentCountAtLeast: true })
    const incidents = await clusterServer(lagging).call(ENGINE_INCIDENTS_DATA)
    const card = (incidents.processes as Array<Record<string, unknown>>).find(
      ({ processDefinitionKey }) => processDefinitionKey === ORDER,
    )
    expect(card).toMatchObject({ incidentCount: 1, incidentCountAtLeast: true })
  })

  it("says a count the cluster stopped as a lower bound", async () => {
    const data = await processOf(() => orderCounted({ incidents: 10_000, incidentsAtLeast: true }))
    expect(data).toMatchObject({ incidentCount: 10_000, incidentCountAtLeast: true })
  })

  it("counts a process the list lacks yet by its scanned incidents, exact where the scan holds them all", async () => {
    const data = await processOf(() =>
      listing((all) => all.filter(({ latest }) => latest.bpmnProcessId !== ORDER)),
    )
    expect(data.incidentCount).toBe(1)
    expect(data).not.toHaveProperty("incidentCountAtLeast")
  })

  it("keeps its counts where the scan fails: the list's, the latest incident unknown", async () => {
    const data = await processOf(() =>
      worldRuntime({ searchIncidents: () => Promise.reject(new Error("search refused")) }),
    )
    expect(data).toMatchObject({ incidentCount: 1, latestIncident: null })
  })

  it("names the engine's processes with open incidents where its own has none", async () => {
    const data = await processOf(() => worldRuntime(), "pulse-dispatch")
    expect(data.incidentCount).toBe(0)
    expect(
      data.siblingsWithIncidents?.map(({ processDefinitionKey, incidentCount }) => [
        processDefinitionKey,
        incidentCount,
      ]),
    ).toEqual([
      [ORDER, 1],
      ["pulse-label", 1],
    ])
  })

  it("leaves a container's split null where the cluster left it undivided, its own told by C6's filters", async () => {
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
    const data = await processOf(
      () => worldRuntime({ getElementStatistics: undivided }),
      "pulse-dispatch",
    )
    const held = data.elements?.activities.filter(({ incidents }) => incidents > 0)
    expect(held).toEqual([
      expect.objectContaining({ incidents: 1, incidentsInCalledInstances: null, undivided: true }),
    ])
    // The container raised none itself (the incident is its called instance's): no affected
    // activity, which its count by element tells (cluster-activities.test.ts, where it fails).
    expect(data.activities).toEqual([])
    expect(data.affectedDiagramActivityCount).toBe(0)
    expect(data.affectedActivityCount).toBe(0)
  })

  it("names an incident at an activity only older versions have apart, as Camunda 7 counts it, never lost", async () => {
    const world = worldRuntime()
    // The world's incident at an activity the latest diagram no longer has.
    const removed = (id: DefinitionId) =>
      world
        .getElementStatistics(id)
        .then((rows) =>
          rows.map((one) =>
            one.incidents > 0 ? { ...one, elementId: ElementId("Activity_Removed") } : one,
          ),
        )
    const runtime = () => worldRuntime({ getElementStatistics: removed })
    const data = await processOf(runtime)
    expect(data.elements?.activities).toContainEqual(
      expect.objectContaining({ activityId: "Activity_Removed", inDiagram: false, incidents: 1 }),
    )
    expect(data).toMatchObject({
      incidentCount: 1,
      affectedDiagramActivityCount: 0,
      affectedActivityCount: 1,
    })
    // The model reads the key's affected activities, as on Camunda 7.
    const facts = await clusterServer(runtime).facts(ENGINE_OPEN_COCKPIT, {
      view: "process-detail",
      processDefinitionKey: ORDER,
    })
    expect(facts).toMatchObject({ rootIncidentCount: 1, affectedActivities: 1 })
  })

  it("keeps its versions and counts where the counts per element fail, and draws none", async () => {
    const data = await processOf(() =>
      worldRuntime({ getElementStatistics: () => Promise.reject(new Error("statistics refused")) }),
    )
    expect(data).toMatchObject({
      elements: null,
      incidentCount: 1,
      affectedDiagramActivityCount: null,
      affectedActivityCount: null,
    })
    expect(data.runningInstances).toBeGreaterThan(0)
  })

  it("says no diagram where the cluster no longer answers the latest version's", async () => {
    const data = await processOf(() =>
      worldRuntime({ getDiagramXml: () => Promise.resolve(undefined) }),
    )
    expect(data).toMatchObject({
      diagramDefinitionId: null,
      totalActivityCount: null,
      affectedDiagramActivityCount: null,
      // The key's affected activities need no diagram.
      affectedActivityCount: 1,
    })
    // Its name the engine's, which needs no diagram.
    expect(data.processDefinitionName).toBe("Order fulfillment")
  })

  it("names the version its counts were summed onto where a version was deployed between the reads", async () => {
    const world = worldRuntime()
    let reads = 0
    const listVersions: ProcessRuntime["listVersions"] = async (process, tenant) => {
      const versions = await world.listVersions(process, tenant)
      reads += 1
      const [latest] = versions
      if (reads === 1 || latest === undefined) return versions
      const deployed = {
        ...latest,
        definition: {
          ...latest.definition,
          id: DefinitionId("2251799813699999"),
          version: latest.definition.version + 1,
        },
        running: 0,
        withIncident: 0,
        incidents: 0,
      }
      return [deployed, ...versions]
    }
    const data = await processOf(() => worldRuntime({ listVersions }))
    expect(data.elements?.version).toBe(data.diagramVersion + 1)
    expect(data.elements?.definitionId).toBe("2251799813699999")
  })

  it("names the older version its counts were summed onto where the screen read a newer one", async () => {
    // The counts' read answered before a version was deployed (its floor), the screen's after.
    const world = worldRuntime()
    const deployedId = DefinitionId("2251799813699999")
    let reads = 0
    let latestId: DefinitionId | undefined
    const listVersions: ProcessRuntime["listVersions"] = async (process, tenant) => {
      const versions = await world.listVersions(process, tenant)
      reads += 1
      const [latest] = versions
      latestId = latest?.definition.id
      if (reads > 1 || latest === undefined) return versions
      const deployed = {
        ...latest,
        definition: {
          ...latest.definition,
          id: deployedId,
          version: latest.definition.version + 1,
        },
        running: 0,
        withIncident: 0,
        incidents: 0,
      }
      return [deployed, ...versions]
    }
    // The deployed version draws as its predecessor.
    const getDiagramXml: ProcessRuntime["getDiagramXml"] = (id) =>
      world.getDiagramXml(id === deployedId && latestId !== undefined ? latestId : id)
    const data = await processOf(() => worldRuntime({ listVersions, getDiagramXml }))
    expect(data.diagramDefinitionId).toBe(deployedId)
    expect(data.elements?.version).toBe(data.diagramVersion - 1)
    expect(data.elements?.definitionId).not.toBe(deployedId)
  })

  it("refuses a key no version of which is deployed, or a tenant without it, as Camunda 7 words it", async () => {
    expect(await refusalOf({ processDefinitionKey: "pulse-gone" })).toContain(
      'No process definition with key "pulse-gone" is deployed on this engine.',
    )
    expect(await refusalOf({ processDefinitionKey: ORDER, tenantId: "north" })).toContain(
      `No process definition with key "${ORDER}" is deployed in tenant "north" on this engine.`,
    )
  })

  it("is engine_open_cockpit's process view, with its facts for the model", async () => {
    const lagging = () => orderCounted({ incidents: 0, withIncident: 0 })
    const facts = await clusterServer(lagging).facts(ENGINE_OPEN_COCKPIT, {
      view: "process-detail",
      processDefinitionKey: ORDER,
    })
    expect(facts).toMatchObject({
      engine: "c8",
      view: "process-detail",
      processDefinitionKey: ORDER,
      rootIncidentCount: 1,
      rootIncidentCountAtLeast: true,
      // Its statistics show no instance with incident yet, but the scan holds its incident: its
      // count is read, as its row's on the overview, never a 0 unread beside an open incident.
      failedJobs: 1,
      affectedActivities: 1,
    })
  })
})
