/**
 * The cluster answers that make shared error-path cases for `pulse status` on a cluster
 * (src/cli/goldens/error-paths-c8.golden.test.ts), beside the answers every Camunda 8 surface
 * shares (error-cases-c8.ts, a copy of the C8 adapter's, which this file leaves alone): the world
 * (c8-cluster-world.ts) with one process, the order, its statistics and one open incident at its
 * charge, an input mapping that failed, of no job. Its instance is the world's, its key beyond
 * 2^53 like the incident's and the incident's version's, which the cluster answers by its key
 * (`incidentWorld`) or with its 404 `NOT_FOUND` (`incidentOfAVersionGone`). A search is answered by
 * its path alone: the order's incident counts once in each incident search, and no job or user task
 * is open. Beside them, a cluster past 10,000 processes with running instances as a status reads it
 * (`pastTheCapForStatus`), for the shared case whose answers stop the processes' statistics there.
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

/** The order waiting at its job (clusterWorld) with an open incident that says `errorMessage`. */
export const incidentSaying =
  (errorMessage: string): EngineAnswer =>
  (request) =>
    request.target === "/v2/incidents/search"
      ? pageOf([{ ...INCIDENT, errorMessage }])
      : clusterWorld(request)

/** The key of an instance the cluster lacks, beyond 2^53. */
export const UNKNOWN_INSTANCE = "9007199254749999"

/** What the world lacks, in the cluster's words by the path of each. */
const LACKED: Readonly<Partial<Record<string, string>>> = {
  [VERSION_PATH]: `Process definition with key '${VERSION_KEY}' not found`,
  [`/v2/process-instances/${UNKNOWN_INSTANCE}`]: `Process Instance with key '${UNKNOWN_INSTANCE}' not found`,
}

/** The same world, which answers the incident's version, and an instance, with 404 `NOT_FOUND`. */
export const incidentOfAVersionGone: EngineAnswer = (request) => {
  const lacked = LACKED[request.target]
  return lacked === undefined
    ? incidentWorld(request)
    : problemOf(404, "NOT_FOUND", lacked, request.target)
}

const STATISTICS_PATH = "/v2/process-definitions/statistics/process-instances"
const BY_VERSION = "/v2/process-definitions/statistics/process-instances-by-version"
const DEFINITIONS = "/v2/process-definitions/search"

/** The process a status of the case names, one of those the statistics count first. */
const NAMED = {
  name: "Process 7",
  resourceName: "process-7.bpmn",
  version: 1,
  versionTag: null,
  processDefinitionId: "pulse-process-7",
  tenantId: "<default>",
  processDefinitionKey: "2251799813685330",
  hasStartForm: false,
}

const NAMED_BY_VERSION = {
  processDefinitionId: NAMED.processDefinitionId,
  processDefinitionKey: NAMED.processDefinitionKey,
  processDefinitionName: NAMED.name,
  tenantId: "<default>",
  processDefinitionVersion: 1,
  activeInstancesWithIncidentCount: 0,
  activeInstancesWithoutIncidentCount: 1,
}

/** The `index`th page of 500 of statistics past 10,000 processes, each with one instance. */
function statisticsPage(index: number): EngineReply {
  const items = Array.from({ length: 500 }, (_, row) => ({
    processDefinitionId: `pulse-process-${String(index * 500 + row)}`,
    tenantId: "<default>",
    latestProcessDefinitionName: null,
    hasMultipleVersions: false,
    activeInstancesWithoutIncidentCount: 1,
    activeInstancesWithIncidentCount: 0,
  }))
  const page = { totalItems: 10_001, hasMoreTotalItems: false, startCursor: null, endCursor: null }
  return { body: { items, page } }
}

const PROCESS_SEARCHES: Readonly<Partial<Record<string, EngineReply>>> = {
  [DEFINITIONS]: pageOf([NAMED]),
  [BY_VERSION]: pageOf([NAMED_BY_VERSION]),
}

/**
 * A cluster past 10,000 processes with running instances as a status reads it: the processes'
 * statistics page after page, each the next 500 processes, past 10,000 (the case
 * statistics-past-10000-rows), and every process search answered with pulse-process-7, the
 * eighth they count, whose statistics it answers by version too.
 */
export function pastTheCapForStatus(): EngineAnswer {
  let pages = 0
  return (request) => {
    if (request.target === STATISTICS_PATH) {
      pages += 1
      return statisticsPage(pages - 1)
    }
    return PROCESS_SEARCHES[request.target] ?? clusterWorld(request)
  }
}
