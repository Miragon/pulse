/**
 * The overview's health per process over its wire (owner decision 2026-11-28, W2-5 of #689): a
 * process is a key in one tenant, as the overview's definitions table below it counts, so the
 * summary counts processes, a key in two tenants as two, and a cause names the processes its root
 * incidents lie in, each with its version's tenant; its keys stay as they were.
 */

import { afterEach, describe, expect, it } from "vitest"
import {
  clientFor,
  startFakeEngine,
  type FakeEngine,
  type FakeRoutes,
} from "../tools/test-support/fake-engine.js"
import { buildEngineHealthData } from "./health-data.js"

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** A root incident at the render of `definitionId`, its run in `tenantId`. */
const failure = (id: string, definitionId: string, tenantId: string | null) => ({
  id,
  rootCauseIncidentId: id,
  processDefinitionId: definitionId,
  processInstanceId: `pi-${id}`,
  activityId: "render",
  incidentType: "failedJob",
  incidentMessage: "Printer offline",
  incidentTimestamp: "2026-04-01T10:00:00.000+0000",
  tenantId,
})

/** A version of the label in `tenantId` (none for null) with `incidents` open root incidents. */
const version = (id: string, tenantId: string | null, incidents: number) => ({
  id,
  instances: incidents + 1,
  failedJobs: 0,
  incidents: incidents === 0 ? [] : [{ incidentType: "failedJob", incidentCount: incidents }],
  definition: { id, key: "label", version: 1, name: `Label ${tenantId ?? "none"}`, tenantId },
})

const STATISTICS: FakeRoutes = {
  "GET /process-definition/statistics": {
    body: [
      version("label:1:none", null, 0),
      version("label:1:north", "pulse-north", 2),
      version("label:1:south", "pulse-south", 1),
    ],
  },
}

async function healthOf(incidents: readonly unknown[]) {
  const engine = await startFakeEngine(
    { ...STATISTICS, "GET /incident": { body: incidents } },
    { body: [] },
  )
  engines.push(engine)
  return buildEngineHealthData(clientFor(engine), "fake")
}

describe("buildEngineHealthData per process", () => {
  it("counts a key in three tenants as three processes, two of them affected", async () => {
    const data = await healthOf([])
    expect(data.summary).toMatchObject({
      totalIncidents: 3,
      affectedDefinitions: 2,
      runningInstances: 6,
      totalDefinitions: 3,
    })
  })

  it("names the processes of one cause apart, a key in two tenants as two, most affected first", async () => {
    const data = await healthOf([
      failure("s1", "label:1:south", "pulse-south"),
      failure("n1", "label:1:north", "pulse-north"),
      failure("n2", "label:1:north", "pulse-north"),
    ])
    expect(data.clusters).toHaveLength(1)
    expect(data.clusters[0]).toMatchObject({
      incidentCount: 3,
      processDefinitionKeys: ["label"],
      processes: [
        { processDefinitionKey: "label", tenantId: "pulse-north" },
        { processDefinitionKey: "label", tenantId: "pulse-south" },
      ],
      processDefinitionName: "Label pulse-north",
    })
  })

  it("names its version's tenant, never the run's, and none for a version without one", async () => {
    const data = await healthOf([failure("shared", "label:1:none", "pulse-east")])
    expect(data.clusters[0]?.processes).toEqual([{ processDefinitionKey: "label" }])
    expect(data.clusters[0]?.processDefinitionName).toBe("Label none")
  })
})
