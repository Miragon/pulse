/**
 * The processes a status of named keys lists on a Camunda 8 cluster, over the server's own Camunda 8
 * wire: each key's own, read once in the floor's 30 s, and anew once a write tool answered on it.
 */

import { expect, it } from "vitest"
import { createC8Connection } from "../lib/engine/c8-connection.js"
import { c8RuntimeOf } from "../lib/engine/engine-runtime.js"
import { dropAfterWrite } from "../lib/engine/per-engine.js"
import { type Answer, c8Platform, CLUSTER, json } from "../lib/engine/test-support/c8-platform.js"
import { clusterOf } from "./cluster-incidents.test-support.js"
import { statusProcessesOf } from "./cluster-status-processes.js"

/** The one version of the process a search or a statistics names, with what it runs. */
const versionNamed: Answer = ({ body }) => {
  const { filter } = JSON.parse(body) as { filter: { processDefinitionId: string } }
  const version = {
    ...filter,
    processDefinitionKey: `1-${filter.processDefinitionId}`,
    version: 1,
    tenantId: "<default>",
    activeInstancesWithoutIncidentCount: 1,
    activeInstancesWithIncidentCount: 0,
  }
  return json({ items: [version], page: { totalItems: 1, hasMoreTotalItems: false } })
}

it("are each key's own, read once within the floor and anew after a write tool answered", async () => {
  const platform = c8Platform({
    "GET /v2/topology": () => json({ gatewayVersion: "8.10.9", brokers: [] }),
    "POST /v2/process-definitions/search": versionNamed,
    "POST /v2/process-definitions/statistics/process-instances-by-version": versionNamed,
  })
  const profile = { id: "c8", baseUrl: CLUSTER }
  const runtime = c8RuntimeOf(createC8Connection(profile, { type: "none" }, {}, platform))
  const { engine } = clusterOf(() => runtime())
  const listed = async (key: string) => {
    const { definitions } = await statusProcessesOf(engine, [key])
    return definitions.map(({ latest }) => latest.bpmnProcessId)
  }

  expect(await listed("pulse-order")).toEqual(["pulse-order"])
  expect(await listed("pulse-label")).toEqual(["pulse-label"])
  const sent = platform.sent.length
  expect(await listed("pulse-order")).toEqual(["pulse-order"])
  expect(platform.sent).toHaveLength(sent)

  dropAfterWrite(engine.backend)
  expect(await listed("pulse-order")).toEqual(["pulse-order"])
  expect(platform.sent.length).toBeGreaterThan(sent)
})
