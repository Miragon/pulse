/**
 * A read the parts of one call share on a Camunda 8 cluster (#767, the follow-up of #823). A call
 * reads through ONE runtime (cluster-runtimes.test.ts), and c8-core's runtime hands every part that
 * asks at once the same read in flight, its failure too. So a cluster's version (GET /v2/topology)
 * that fails once fails each part that waits on it as a failure of that part's own read would: the
 * list of processes is primary and fails the call, where a part beside it would degrade (what the
 * cluster says it is, the health's day counts). No part reads it again within the call, and the
 * runtime forgets the failure (c8-core's version-floor.test.ts), so the next call reads it anew and
 * answers whole. Before, each part read the version through a runtime of its own, so a request
 * that failed once failed only the part that sent it, which part depending on the order they sent.
 */

import { describe, expect, it } from "vitest"
import { createC8Connection } from "../../lib/engine/c8-connection.js"
import { c8RuntimeOf } from "../../lib/engine/engine-runtime.js"
import { c8Platform, CLUSTER, json, problem } from "../../lib/engine/test-support/c8-platform.js"
import { ENGINE_HEALTH_DATA, ENGINE_SCREEN_PROCESSES_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

/** A page of a search that holds `items`, all of them. */
const rows = (items: readonly object[] = []) =>
  json({ items, page: { totalItems: items.length, hasMoreTotalItems: false } })

/** The cluster's one process, its latest version and its running instances, none in trouble. */
const ORDER = {
  processDefinitionKey: "2251799813685249",
  processDefinitionId: "pulse-order",
  version: 1,
  tenantId: "<default>",
}
const RUNNING = {
  processDefinitionId: "pulse-order",
  tenantId: "<default>",
  activeInstancesWithoutIncidentCount: 3,
  activeInstancesWithIncidentCount: 0,
}

/**
 * A cluster of one process behind the server's own C8 wire, a runtime per call as the server builds
 * it, whose version read answers 500 the first time and 8.10.9 after.
 */
function clusterFailingOnce() {
  let topologies = 0
  const platform = c8Platform({
    "GET /v2/topology": () =>
      (topologies += 1) === 1
        ? problem(500, "INTERNAL", "gateway restarting")
        : json({ gatewayVersion: "8.10.9", brokers: [] }),
    "POST /v2/process-definitions/search": () => rows([ORDER]),
    "POST /v2/process-definitions/statistics/process-instances": () => rows([RUNNING]),
    "POST /v2/process-instances/search": () => rows(),
    "POST /v2/incidents/search": () => rows(),
  })
  const connection = createC8Connection(
    { id: "c8", baseUrl: CLUSTER },
    { type: "none" },
    {},
    platform,
  )
  const sentTopologies = () => platform.sent.filter(({ path }) => path === "/v2/topology").length
  return { server: clusterServer(c8RuntimeOf(connection)), sentTopologies }
}

describe("a cluster's version that fails once, which the parts of a call share", () => {
  it.each([
    [
      "the web app's engine screen",
      ENGINE_SCREEN_PROCESSES_DATA,
      { info: { product: "Camunda 8", version: "8.10.9" } },
    ],
    ["the cockpit's health", ENGINE_HEALTH_DATA, { summary: { started24h: 0, completed24h: 0 } }],
  ])("fails %s once, and the next call reads it anew", async (_, tool, whole) => {
    const { server, sentTopologies } = clusterFailingOnce()
    const failed = await server.result(tool)
    expect(failed.isError, JSON.stringify(failed)).toBe(true)
    expect(failed.content[0]?.text).toContain("[500 INTERNAL] gateway restarting")
    // One read of the version a call: the parts beside the list of processes waited on it.
    expect(sentTopologies()).toBe(1)
    // Nothing of the failure stays: the next call reads the version again and answers whole.
    expect(await server.call(tool)).toMatchObject(whole)
    expect(sentTopologies()).toBe(2)
  })
})
