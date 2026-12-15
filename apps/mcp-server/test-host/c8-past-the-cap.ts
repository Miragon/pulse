import {
  type EngineAnswer,
  type EngineReply,
  startC8Engine,
} from "../test/engine-goldens/fake-c8-cluster.js"

/**
 * A Camunda 8 cluster past its cap of 10,000 processes with running instances, for test:web's
 * `pastCap` deployment (owner decision B of #941): its statistics of the processes answer 20 pages
 * of 500 rows and count 10,001, so the engine screen's list fails at the cap, while the status's
 * read lists the first 10,000 and the cluster's count of its open incidents, {@link OPEN_INCIDENTS},
 * judges it Degraded, as the engine module's `engine-status.c8-cap.test.ts` builds its cluster. Its
 * one latest version names one process, its incident scan finds none, and it counts no open user
 * task and no job of a worker; any other request is a 404. No login: a profile without `auth`
 * reads a cluster on loopback over plain http. Kept free of the server graph, so the spec's
 * workers never load it.
 */

/** The cluster's own count of its open incidents: Degraded by the default thresholds. */
const OPEN_INCIDENTS = 3

const STATISTICS = "/v2/process-definitions/statistics/process-instances"
const ROWS_PER_PAGE = 500

/** A search's answer: `items`, and `totalItems` as the cluster counts them. */
const page = (items: readonly unknown[], totalItems = items.length): EngineReply => ({
  body: { items, page: { totalItems, hasMoreTotalItems: false } },
})

/** The statistics' page from row `from`: 500 processes, each with one running instance. */
const statisticsFrom = (from: number): EngineReply =>
  page(
    Array.from({ length: ROWS_PER_PAGE }, (_, row) => ({
      processDefinitionId: `pulse-process-${String(from + row)}`,
      tenantId: "<default>",
      activeInstancesWithoutIncidentCount: 1,
      activeInstancesWithIncidentCount: 0,
    })),
    10_001,
  )

/** The one latest version the cluster's search of its versions names. */
const VERSION = {
  processDefinitionKey: "2251799813685330",
  processDefinitionId: "pulse-process-7",
  version: 1,
  name: "Process 7",
  tenantId: "<default>",
}

/** What a request's JSON body asks for its page: its first row and its size. */
function pageOf(body: string | undefined): { from: number; limit?: number } {
  const asked = (JSON.parse(body ?? "{}") as { page?: { from?: number; limit?: number } }).page
  return { from: asked?.from ?? 0, ...(asked?.limit === undefined ? {} : { limit: asked.limit }) }
}

const answer: EngineAnswer = ({ method, target, body }) => {
  const path = new URL(target, "http://cluster").pathname
  if (method === "GET" && path === "/v2/topology") return { body: { gatewayVersion: "8.10.9" } }
  if (method !== "POST") return { status: 404, body: { title: "NOT_FOUND" } }
  switch (path) {
    case "/v2/process-definitions/search":
      return page([VERSION])
    case STATISTICS:
      return statisticsFrom(pageOf(body).from)
    case "/v2/incidents/search":
      // The count of its open incidents asks no row; its scan of the newest finds none.
      return pageOf(body).limit === 0 ? page([], OPEN_INCIDENTS) : page([])
    case "/v2/user-tasks/search":
    case "/v2/jobs/search":
      return page([])
    default:
      return { status: 404, body: { title: "NOT_FOUND" } }
  }
}

/** The cluster on loopback, and its profile. */
export async function startPastTheCapCluster() {
  const engine = await startC8Engine(answer)
  return {
    profile: { url: `${engine.origin}/v2`, flavor: "camunda8" },
    close: () => engine.close(),
  }
}
