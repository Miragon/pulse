/**
 * The versions the cockpit's process of a Camunda 8 cluster reads (#767, the follow-up of #823 and
 * #828): its process screen and its counts per element list the process's versions in one search a
 * call (the call's shared counts), and the scan of its key and the counts' newest incidents name
 * the versions their incidents fall in from that search, so no version is read again by its key or
 * in a search of its own, as each was before (by key where they named eight or fewer, else in a
 * search of their own). The engine's list of every process's latest version still answers the
 * latest version beside the process's own search: a different question, read once. Each version's
 * jobs without retries at charge (#841 J6) are counts, which name no version, and so are the open
 * user tasks there, read where a version other than the diagram's holds a token (#941).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8Runtime, type CamundaTransport } from "@miragon/pulse-c8-core"
import { currentMcpCall, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { buildContractActivityCounts } from "./activity-counts.js"
import { buildClusterProcessData } from "./cluster-process.js"

const PROCESS = "pulse-order"
const XML = `<definitions><process id="${PROCESS}"><serviceTask id="charge" /></process></definitions>`
const CREATED = "2026-12-05T11:00:00.000Z"

const keyOf = (version: number) => String(2251799813685248 + version)

/** The process's versions, the newest first, each with one instance and its incident at charge. */
function versionsOf(count: number) {
  return Array.from({ length: count }, (_, at) => count - at).map((version) => ({
    processDefinitionKey: keyOf(version),
    processDefinitionId: PROCESS,
    version,
    tenantId: "<default>",
  }))
}

const page = (items: readonly object[], total = items.length) => ({
  items,
  page: { totalItems: total, hasMoreTotalItems: false },
})

interface Search {
  readonly filter?: Readonly<Record<string, unknown>>
  readonly page?: { readonly limit?: number }
}

/** Whether `row` holds what `filter` asks of its keys, its process and its element. */
const matches = (row: Readonly<Record<string, unknown>>, filter: Search["filter"] = {}) =>
  ["processDefinitionKey", "processDefinitionId", "elementId"].every((field) => {
    const asked = filter[field]
    if (asked === undefined) return true
    const among = (asked as { readonly $in?: readonly unknown[] }).$in
    return among === undefined ? asked === row[field] : among.includes(row[field])
  })

/**
 * A cluster of the process in `count` versions, each running one instance with an incident at
 * charge, answering every read the route sends, each request in `sent` (a definitions search with
 * its filter).
 */
function clusterOf(count: number) {
  const versions = versionsOf(count)
  const incidents = versions.map(({ processDefinitionKey }, at) => ({
    incidentKey: String(9000 + at),
    processInstanceKey: String(8000 + at),
    processDefinitionKey,
    processDefinitionId: PROCESS,
    elementId: "charge",
    errorType: "JOB_NO_RETRIES",
    errorMessage: "Card expired",
    state: "ACTIVE",
    creationTime: CREATED,
    elementInstanceKey: String(7000 + at),
    jobKey: String(6000 + at),
    tenantId: "<default>",
  }))
  const one = { activeInstancesWithoutIncidentCount: 0, activeInstancesWithIncidentCount: 1 }
  const answers: Record<string, (search: Search) => unknown> = {
    "GET /topology": () => ({ gatewayVersion: "8.10.9", brokers: [] }),
    "POST /process-definitions/search": ({ filter = {} }) =>
      page(filter.isLatestVersion === true ? versions.slice(0, 1) : versions),
    "POST /process-definitions/statistics/process-instances": () => ({
      items: [
        {
          processDefinitionId: PROCESS,
          tenantId: "<default>",
          activeInstancesWithoutIncidentCount: 0,
          activeInstancesWithIncidentCount: count,
        },
      ],
    }),
    "POST /process-definitions/statistics/process-instances-by-version": () => ({
      items: versions.map((version) => ({
        ...version,
        processDefinitionVersion: version.version,
        ...one,
      })),
    }),
    "POST /incidents/search": ({ filter, page: asked }) => {
      const found = incidents.filter((row) => matches(row, filter))
      return page(found.slice(0, asked?.limit ?? found.length), found.length)
    },
    "POST /process-instances/search": () => page([]),
    // Counted only: each incident's job, out of retries at charge; none names no element, and
    // none is a job-worker user task's.
    "POST /jobs/search": ({ filter, page: asked }) => {
      const found = incidents
        .map((row) => ({ ...row, elementId: "charge" }))
        .filter((row) => filter?.type !== "io.camunda.zeebe:userTask" && matches(row, filter))
      expect(asked?.limit).toBe(0)
      return page([], found.length)
    },
    // The charge's open user tasks, read for the older versions' tokens there: none.
    "POST /user-tasks/search": () => page([]),
  }
  const sent: string[] = []
  const answer = (route: string, body: Search = {}) => {
    sent.push(route.endsWith("/search") ? `${route} ${JSON.stringify(body.filter)}` : route)
    const byKey = /^GET \/process-definitions\/(\d+)$/.exec(route)
    if (byKey !== null) return versions.find((version) => version.processDefinitionKey === byKey[1])
    if (/^POST \/process-definitions\/\d+\/statistics\/element-instances$/.test(route)) {
      return { items: [{ elementId: "charge", active: 1, incidents: 1 }] }
    }
    const read = answers[route]
    if (read === undefined) throw new Error(`no answer to ${route}`)
    return read(body)
  }
  const transport: CamundaTransport = {
    get: (path) => Promise.resolve(answer(`GET ${path}`)),
    post: (path, body) => Promise.resolve(answer(`POST ${path}`, body as Search)),
    text: (path) => {
      sent.push(`GET ${path}`)
      return Promise.resolve(XML)
    },
    failure: () => undefined,
  }
  const wordsOf = () => ({ message: "failed" })
  const engine = {
    dialect: "c8",
    engineId: "c8",
    provider: { branding: { displayName: "Camunda 8" } },
    backend: { runtime: () => C8Runtime.over(transport, { wordsOf, currentCall: currentMcpCall }) },
  } as unknown as ResolvedContractEngine
  return { engine, sent }
}

/** The reads of versions among `sent`: each definitions search with its filter, each by its key. */
const versionReads = (sent: readonly string[]) =>
  sent
    .filter(
      (route) =>
        route.startsWith("POST /process-definitions/search") ||
        /^GET \/process-definitions\/\d+$/.test(route),
    )
    .sort()

const LATEST = `POST /process-definitions/search {"isLatestVersion":true}`
const OF_PROCESS = `POST /process-definitions/search {"processDefinitionId":"${PROCESS}"}`

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T12:00:00.000Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

/** `build` as one tool call, the scope the server reads a cluster in (`currentMcpCall`). */
const inACall = <T>(build: () => Promise<T>): Promise<T> => runWithMcpRequestInfo({}, build)

describe("the versions the process of a Camunda 8 cluster reads in a call", () => {
  it.each([2, 9])("the cockpit's process: %i versions in one search", async (count) => {
    const { engine, sent } = clusterOf(count)

    const view = await inACall(() =>
      buildClusterProcessData(engine, { processDefinitionKey: PROCESS }),
    )

    expect(view).toMatchObject({ incidentCount: count, latestIncident: CREATED })
    expect(view.elements?.versionsCounted).toBe(count)
    // The engine's processes list every process's latest version; the process's own, all of them.
    expect(versionReads(sent)).toEqual([LATEST, OF_PROCESS])
  })

  it("the counts per element: 2 versions in one search", async () => {
    const { engine, sent } = clusterOf(2)

    const counts = await inACall(() =>
      buildContractActivityCounts(engine, { processDefinitionKey: PROCESS }),
    )

    expect(counts).toMatchObject({
      versionsCounted: 2,
      activities: [{ incidents: 2, failedJobs: 2 }],
    })
    expect(counts.activities[0]).not.toHaveProperty("failedJobsAtLeast")
    expect(counts.activities[0]?.latestIncident).not.toBeNull()
    expect(versionReads(sent)).toEqual([LATEST, OF_PROCESS])
  })
})
