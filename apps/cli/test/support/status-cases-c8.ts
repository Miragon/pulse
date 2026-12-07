/**
 * The cluster answers that make shared error-path cases for `pulse status` on a cluster
 * (src/cli/goldens/error-paths-c8.golden.test.ts), beside the answers every Camunda 8 surface
 * shares (error-cases-c8.ts, a copy of the C8 adapter's, which this file leaves alone): the world
 * (c8-cluster-world.ts) with one process, the order, its statistics and one open incident at its
 * charge, an input mapping that failed, of no job. Its instance is the world's, its key beyond
 * 2^53 like the incident's and the incident's version's, which the cluster answers by its key
 * (`incidentWorld`) or with its 404 `NOT_FOUND` (`incidentOfAVersionGone`). The loopback engine
 * records no body, so a search is answered by its path: the order's incident counts once in each
 * incident search, and no job or user task is open.
 */

import { clusterWorld, INSTANCE_KEY, problemOf } from "./c8-cluster-world.js"
import type { EngineAnswer, EngineReply } from "./c8-loopback.js"

/** The key of the order's version the incident names, beyond 2^53. */
const VERSION_KEY = "9007199254741009"

const ORDER = {
  name: "Order fulfillment",
  resourceName: "order.bpmn",
  version: 2,
  versionTag: null,
  processDefinitionId: "pulse-order",
  tenantId: "<default>",
  processDefinitionKey: "2251799813685326",
  hasStartForm: false,
}

const VERSION = { ...ORDER, version: 1, processDefinitionKey: VERSION_KEY }

const STATISTICS = {
  processDefinitionId: "pulse-order",
  tenantId: "<default>",
  latestProcessDefinitionName: "Order fulfillment",
  hasMultipleVersions: true,
  activeInstancesWithoutIncidentCount: 0,
  activeInstancesWithIncidentCount: 1,
}

const INCIDENT = {
  processDefinitionId: "pulse-order",
  errorType: "IO_MAPPING_ERROR",
  errorMessage: "failed to evaluate expression 'order.total': no variable found for name 'order'",
  elementId: "Activity_ChargePayment",
  creationTime: "2026-11-15T08:42:01.002Z",
  state: "ACTIVE",
  tenantId: "<default>",
  incidentKey: "9007199254741007",
  processDefinitionKey: VERSION_KEY,
  processInstanceKey: INSTANCE_KEY,
  rootProcessInstanceKey: INSTANCE_KEY,
  elementInstanceKey: "9007199254741001",
  jobKey: null,
}

const VERSION_PATH = `/v2/process-definitions/${VERSION_KEY}`

function pageOf(items: readonly unknown[]): EngineReply {
  const cursor = items.length === 0 ? null : "WzkwMDcxOTkyNTQ3NDEwMDdd"
  const page = { totalItems: items.length, hasMoreTotalItems: false }
  return { body: { items, page: { ...page, startCursor: cursor, endCursor: cursor } } }
}

const SEARCHES: Readonly<Partial<Record<string, readonly unknown[]>>> = {
  "/v2/process-definitions/search": [ORDER],
  "/v2/process-definitions/statistics/process-instances": [STATISTICS],
  "/v2/incidents/search": [INCIDENT],
  "/v2/jobs/search": [],
}

/** The world with the order, its statistics and its open incident, whose version it answers. */
export const incidentWorld: EngineAnswer = (request) => {
  if (request.target === VERSION_PATH) {
    return { body: VERSION }
  }
  const items = SEARCHES[request.target]
  return items === undefined ? clusterWorld(request) : pageOf(items)
}

/** The same world, which answers the incident's version with its 404 `NOT_FOUND`. */
export const incidentOfAVersionGone: EngineAnswer = (request) =>
  request.target === VERSION_PATH
    ? problemOf(
        404,
        "NOT_FOUND",
        `Process definition with key '${VERSION_KEY}' not found`,
        request.target,
      )
    : incidentWorld(request)
