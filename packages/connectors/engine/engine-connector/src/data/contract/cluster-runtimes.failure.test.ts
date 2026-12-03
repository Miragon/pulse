/**
 * A read the parts of one call share on a Camunda 8 cluster (#767, the follow-up of #823). A call
 * reads through ONE runtime (cluster-runtimes.test.ts), and each part through a part of its own of
 * it (`partOf`, c8-core's `C8Runtime.part`): the part that asks first reads the cluster's version
 * (GET /v2/topology), and every part that asks meanwhile waits on that read. Where it fails, the
 * part that sent it fails as its own read's failure would, and each part that waited reads it once
 * itself, as it did through a runtime of its own before #827. The part the answer does without asks
 * first (what the cluster says it is, the health's day counts), so a version read that fails once
 * leaves that part unknown, and the list of processes and the scan, which are primary, answer: the
 * answers of main before #827 where that part's version read reached the cluster first, never a
 * read the transport would see as a retry. The runtime forgets the failure (c8-core's
 * version-floor.test.ts), so the next call reads it anew and answers whole.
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
      "the web app's engine screen, what the cluster is unknown",
      ENGINE_SCREEN_PROCESSES_DATA,
      { info: null, processes: [{ bpmnProcessId: "pulse-order", running: 3 }] },
      { info: { product: "Camunda 8", version: "8.10.9" } },
    ],
    [
      "the cockpit's health, its day counts unknown",
      ENGINE_HEALTH_DATA,
      { summary: { runningInstances: 3, started24h: null, completed24h: null } },
      { summary: { started24h: 0, completed24h: 0 } },
    ],
  ])("answers %s, and the next call reads it anew", async (_, tool, degraded, whole) => {
    const { server, sentTopologies } = clusterFailingOnce()
    expect(await server.call(tool)).toMatchObject(degraded)
    // The part that asked first read it and failed; the parts that waited on it read it again.
    expect(sentTopologies()).toBe(2)
    // Nothing of the failure stays: the next call reads the version again and answers whole.
    expect(await server.call(tool)).toMatchObject(whole)
    expect(sentTopologies()).toBe(3)
  })
})
