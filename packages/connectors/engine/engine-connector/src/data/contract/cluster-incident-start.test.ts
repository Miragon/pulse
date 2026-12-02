/**
 * A Camunda 8 cluster's incident as `engine_open_cockpit` opens it (#767, slice C7): the cockpit's
 * incident view reads Camunda 7's alone, so a start of it on a cluster opens at the instance that
 * holds the incident, that incident in focus, which the contract names (C6's `getIncident`), its
 * data the instance's feed's and its facts naming the incident; an incident the cluster does not
 * hold open is refused, never an instance guessed. Over the engine contract's runtime of a cluster
 * (the kit's fake world).
 */

import { describe, expect, it, vi } from "vitest"
import { ElementId, type Incident } from "@miragon/pulse-engine-core"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { z } from "zod"
import { WORLD_ELEMENT } from "@miragon/pulse-engine-core/testing"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_INSTANCE_DETAIL_DATA, ENGINE_OPEN_COCKPIT } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import { createEngineRegistry } from "../../lib/engine/resolve-engine.js"
import { createPlugin } from "../../plugin.js"
import type { CockpitAppData } from "../../view-models.js"

/** The world's open incident at pulse-order's charge, as the contract lists it. */
async function chargeIncident(): Promise<Incident> {
  const page = await worldRuntime().searchIncidents(
    { elementId: ElementId(WORLD_ELEMENT.chargePayment) },
    { limit: 1 },
  )
  return page.items[0] ?? expect.fail("the world holds no incident at the charge")
}

/** The text of `engine_open_cockpit`'s answer to `args` on a cluster whose runtime `runtime` builds. */
async function openText(runtime: () => ReturnType<typeof worldRuntime>, args: object) {
  const cluster = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" as const }
  const registry = createEngineRegistry([cluster], () => expect.fail("no Camunda 7 client"), {
    contractRuntime: () => runtime,
  })
  const recording = recordingModuleServer()
  createPlugin({ engines: [cluster], toolset: "read-only" }, registry).register(recording.server)
  const tool = recording.tool(ENGINE_OPEN_COCKPIT)
  const result = (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
    isError?: boolean
    content: Array<{ text?: string }>
  }
  return { isError: result.isError === true, text: result.content[0]?.text ?? "" }
}

describe("a Camunda 8 cluster's incident, as engine_open_cockpit opens it", () => {
  it("opens the instance that holds it, the incident in focus, with the instance's own data", async () => {
    const incident = await chargeIncident()
    const server = clusterServer(() => worldRuntime())
    const args = { view: "incident-detail", incidentId: incident.id }
    const opened = (await server.call(ENGINE_OPEN_COCKPIT, args)) as unknown as CockpitAppData
    expect(opened.start?.view).toEqual({
      section: "instance-detail",
      processInstanceId: incident.instanceId,
      incidentId: incident.id,
    })
    const instance = await server.call(ENGINE_INSTANCE_DETAIL_DATA, {
      processInstanceId: incident.instanceId,
    })
    // The instance's feed's payload, read anew (its "As of" the read's own).
    expect({ ...opened.start?.data, fetchedAt: null }).toEqual({ ...instance, fetchedAt: null })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, args)
    expect(facts).toMatchObject({
      engine: "c8",
      view: "instance-detail",
      processInstanceId: incident.instanceId,
      incidentId: incident.id,
    })
  })

  it("asks the cluster for the incident by its id, and reads no incident view's feed", async () => {
    const incident = await chargeIncident()
    const world = worldRuntime()
    const getIncident = vi.fn((id: Incident["id"]) => world.getIncident(id))
    await clusterServer(() => worldRuntime({ getIncident })).call(ENGINE_OPEN_COCKPIT, {
      view: "incident-detail",
      incidentId: incident.id,
    })
    expect(getIncident).toHaveBeenCalledWith(incident.id)
  })

  it("refuses an incident the cluster does not hold open, naming no instance", async () => {
    const refused = await openText(
      () => worldRuntime({ getIncident: () => Promise.resolve(undefined) }),
      { view: "incident-detail", incidentId: "2251799813685382" },
    )
    expect(refused.isError).toBe(true)
    expect(refused.text).toMatch(
      /^\[UNKNOWN_INCIDENT\] Incident "2251799813685382" is not open on engine "c8"/,
    )
  })
})
