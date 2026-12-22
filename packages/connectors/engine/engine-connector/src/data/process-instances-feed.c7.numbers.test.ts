/**
 * The cockpit's instance list of a Camunda 7 engine by variable conditions shows the numbers the
 * model reads (#980, D2): over one loopback engine its feed lists the rows and counts
 * `engine_get_screen`'s `instances` lists of the same process and conditions, a count past
 * c7-core's cap a lower bound on both.
 */

import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { VARIABLE_COUNT_MOST } from "@miragon/pulse-c7-core/runtime"
import type { ProcessInstanceListData } from "@miragon/pulse-screens"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"
import { resolveRuntimeEngine } from "../lib/engine/resolve-engine.js"
import { registerScreenTools } from "../tools/screens.js"
import {
  callTool,
  captureTools,
  type FakeEngine,
  type RecordedRequest,
  registryFor,
  startFakeEngine,
} from "../tools/test-support/fake-engine.js"
import type { ScreenFormData } from "./json-forms.js"
import { processInstancesFeed } from "./route-feeds.js"

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

const VERSION = "order:3:a1"
const DEFINITION = { id: VERSION, key: "order", version: 3, name: "Order", resource: "order.bpmn" }
const rowOf = (id: string) => ({
  id,
  processDefinitionId: VERSION,
  processDefinitionKey: "order",
  processDefinitionVersion: 3,
  state: "ACTIVE",
  startTime: "2026-12-01T10:00:00.000+0000",
})

/** Rows past the cap of the running instances alone, the ended ones counted 7. */
async function answer(request: RecordedRequest) {
  const body = (request.body ?? {}) as { unfinished?: boolean; finished?: boolean }
  if (request.path === "/history/process-instance") {
    if (request.query.firstResult === String(VARIABLE_COUNT_MOST)) {
      return { body: body.unfinished ? [rowOf("past")] : [] }
    }
    return { body: [rowOf("pi-2"), rowOf("pi-1")] }
  }
  if (request.path === "/history/process-instance/count") return { body: { count: 7 } }
  if (request.path.endsWith("/count")) return { body: { count: 0 } }
  if (request.path === "/process-definition/statistics") {
    return {
      body: [{ id: VERSION, instances: 2, failedJobs: 0, incidents: [], definition: DEFINITION }],
    }
  }
  if (request.path === "/process-definition") return { body: [DEFINITION] }
  return { body: [] }
}

const CONDITIONS = {
  processDefinitionKey: "order",
  variables: [{ name: "orderId", operator: "equals", value: "1001" }],
}

describe("the cockpit's Camunda 7 list by variable conditions, against the model's", () => {
  it("lists and counts as engine_get_screen's instances of the same conditions", async () => {
    const engine = await startFakeEngine({}, answer)
    engines.push(engine)
    const registry = registryFor(engine)
    const screenTool = captureTools(registerScreenTools).get("engine_get_screen")
    if (!screenTool) throw new Error("engine_get_screen is not registered")

    const feed = await processInstancesFeed.read(
      z.object(processInstancesFeed.shape).parse(CONDITIONS),
      resolveRuntimeEngine("fake", registry),
      { healthThresholds: DEFAULT_VERDICT_THRESHOLDS },
    )
    const form = (await callTool(screenTool, registry, {
      screen: "instances",
      scope: "running",
      ...CONDITIONS,
    })) as ScreenFormData
    const screen = form.data as ProcessInstanceListData

    expect(feed.instances.map(({ id }) => id)).toStrictEqual(screen.rows.map(({ id }) => id))
    expect(feed.allCount).toBe(screen.counts?.running)
    expect(feed.withIncidentCount).toBe(screen.counts?.withIncident)
    expect(feed.allCount).toBe(VARIABLE_COUNT_MOST)
    expect(feed.atLeast).toContain("allCount")
    expect(screen.counts?.atLeast).toContain("running")
  })
})
