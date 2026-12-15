/**
 * `engine_status` on a Camunda 8 cluster past 10,000 processes with running instances (owner
 * decision 26 of #841, after #876), over the server's own Camunda 8 wire against a loopback cluster
 * that replays its answers: the status of the whole cluster lists the processes c8-core read of the
 * statistics' 20 pages, a lower bound named in `truncated`, and counts and judges by the cluster's
 * own count of its open incidents, while the engine screen still fails at the cap; that answer
 * stands on its floor of 30 s, so a status within it reads none of the pages again; a status of a
 * named process reads that process's versions and its statistics by version alone, and its diagram
 * for its open user tasks (#941 call 2), and none of the 20 pages. The web app's verdict feed
 * judges past the cap as the status does (owner decision B of #941), and the views that fail there
 * (the engine screen, the chat's overview and its health) find the failure on the list's floor for
 * its 30 s (Q1 of #941), sending none of the 20 pages within them, while a failure that is not the
 * cap's is read again. The engine screen's feed says the cap's failure under a code of its own,
 * which the web app reads to show the verdict there, where the model's screen keeps the contract's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { c8StatusServer } from "../lib/core-adapter/c8-status.test-support.js"
import { SCREEN_FLOOR_MS } from "../data/screens/screen-floor.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
} from "../tool-names.js"

const ENGINE = "c8-past-the-cap"
const NAMED = "pulse-process-7"
const STATISTICS = "/v2/process-definitions/statistics/process-instances"
const PAST_THE_CAP = /more than 10,000 processes with running instances/

const VERSION = {
  processDefinitionKey: "2251799813685330",
  processDefinitionId: NAMED,
  version: 1,
  name: "Process 7",
  tenantId: "<default>",
}

/** The named process's diagram: no user task, so no task can wait in it. */
const NAMED_DIAGRAM =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs">' +
  `<bpmn:process id="${NAMED}" isExecutable="true"><bpmn:startEvent id="Start"/>` +
  '<bpmn:serviceTask id="Work"/><bpmn:endEvent id="End"/></bpmn:process></bpmn:definitions>'

const OPEN_TASKS = ["CREATING", "CREATED", "ASSIGNING", "UPDATING", "COMPLETING", "CANCELING"]
const OLDEST_FIRST = [{ field: "creationDate", order: "ASC" }]
const WORKER_TASKS = {
  endTime: { $exists: false },
  state: { $neq: "ERROR_THROWN" },
  type: "io.camunda.zeebe:userTask",
  kind: "BPMN_ELEMENT",
}
const FEWEST_RETRIES_FIRST = [
  { field: "retries", order: "ASC" },
  { field: "jobKey", order: "ASC" },
]

const NEWEST_FIRST = [
  { field: "creationTime", order: "DESC" },
  { field: "incidentKey", order: "ASC" },
]

/** The `index`th page of 500 of statistics past 10,000 processes, each with one instance. */
const statisticsPage = (index: number) => ({
  method: "POST",
  path: STATISTICS,
  body: { page: { from: index * 500, limit: 500 } },
  answer: {
    items: Array.from({ length: 500 }, (_, row) => ({
      processDefinitionId: `pulse-process-${String(index * 500 + row)}`,
      tenantId: "<default>",
      activeInstancesWithoutIncidentCount: 1,
      activeInstancesWithIncidentCount: 0,
    })),
    page: { totalItems: 10_001, hasMoreTotalItems: false },
  },
})

const search = (
  path: string,
  body: object,
  items: readonly unknown[],
  totalItems = items.length,
) => ({
  method: "POST",
  path,
  body,
  answer: { items, page: { totalItems, hasMoreTotalItems: false } },
})

/** The cluster's count of its open incidents: a search of no row, `open` its total. */
const openIncidents = (open: number) =>
  search(
    "/v2/incidents/search",
    { filter: { state: "ACTIVE" }, sort: NEWEST_FIRST, page: { limit: 0 } },
    [],
    open,
  )

/**
 * The cluster's answers, its count of open incidents `open`, the first `pages` of the statistics'
 * 20 pages answered (a page past them fails with a 500).
 */
const answersOf = (open: number, pages = 20) => [
  { method: "GET", path: "/v2/topology", answer: { gatewayVersion: "8.10.9" } },
  openIncidents(open),
  search(
    "/v2/process-definitions/search",
    { filter: { isLatestVersion: true }, page: { limit: 500 } },
    [VERSION],
  ),
  ...Array.from({ length: pages }, (_, index) => statisticsPage(index)),
  search(
    "/v2/process-definitions/search",
    {
      filter: { processDefinitionId: NAMED },
      sort: [{ field: "version", order: "DESC" }],
      page: { limit: 500 },
    },
    [VERSION],
  ),
  search(
    "/v2/process-definitions/statistics/process-instances-by-version",
    { filter: { processDefinitionId: NAMED }, page: { from: 0, limit: 500 } },
    [
      {
        processDefinitionKey: VERSION.processDefinitionKey,
        activeInstancesWithoutIncidentCount: 1,
        activeInstancesWithIncidentCount: 0,
      },
    ],
  ),
  ...[{}, { processDefinitionId: NAMED }].map((filter) =>
    search(
      "/v2/incidents/search",
      { filter: { ...filter, state: "ACTIVE" }, sort: NEWEST_FIRST, page: { limit: 100 } },
      [],
    ),
  ),
  search(
    "/v2/user-tasks/search",
    { filter: { state: { $in: OPEN_TASKS } }, sort: OLDEST_FIRST, page: { limit: 0 } },
    [],
  ),
  search(
    "/v2/jobs/search",
    { filter: WORKER_TASKS, sort: FEWEST_RETRIES_FIRST, page: { limit: 0 } },
    [],
  ),
  {
    method: "GET",
    path: `/v2/process-definitions/${VERSION.processDefinitionKey}/xml`,
    text: NAMED_DIAGRAM,
    contentType: "text/xml",
  },
]

let cluster: RecordedEngine

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T12:00:00Z") })
  cluster = await startRecordedEngine(answersOf(0))
})

afterEach(async () => {
  vi.useRealTimers()
  await cluster.close()
})

/**
 * A cluster that counts `open` open incidents and answers `pages` of the statistics, in place of
 * the one each test starts with.
 */
async function countingCluster(open: number, pages?: number): Promise<void> {
  await cluster.close()
  cluster = await startRecordedEngine(answersOf(open, pages))
}

const sentTo = (path: string) => cluster.seen.filter(({ target }) => target === path).length

describe("engine_status on a cluster past 10,000 processes with running instances", () => {
  it("lists the processes it read as a lower bound and judges by the incident search", async () => {
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    const status = await server.status()

    expect(status).toMatchObject({
      status: "ok",
      definitions: [{ key: NAMED, name: "Process 7", instances: 1, incidents: 0 }],
      definitionsAtLeast: true,
      rootIncidentsTotal: 0,
      tasks: { open: 0 },
      truncated: ["definitions: those of the first 10,000 processes, more not read"],
    })
    expect(sentTo(STATISTICS)).toBe(20)
    expect(cluster.unanswered).toEqual([])
    await expect(server.read(ENGINE_SCREEN_PROCESSES_DATA, {})).rejects.toThrow(PAST_THE_CAP)
  })

  it("reads the processes past the cap once in its floor's 30 s, for every status of the cluster", async () => {
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    await server.status()
    const sent = sentTo(STATISTICS)
    const counted = sentTo("/v2/incidents/search")
    const again = await server.status()

    expect(again).toMatchObject({ definitionsAtLeast: true, rootIncidentsTotal: 0 })
    expect(sentTo(STATISTICS)).toBe(sent)
    expect(sentTo("/v2/incidents/search")).toBe(counted)
  })

  it("counts and judges by the cluster's count of its open incidents past the cap", async () => {
    await countingCluster(60)
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    const status = await server.status()

    expect(status).toMatchObject({ status: "critical", rootIncidentsTotal: 60 })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
  })

  it("reads a named process's versions and statistics alone, none of the 20 pages", async () => {
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    const status = await server.status([NAMED])

    // Its diagram draws no user task, so its open user tasks are 0 without a count.
    expect(status).toMatchObject({
      status: "ok",
      definitions: [{ key: NAMED, instances: 1 }],
      rootIncidentsTotal: 0,
      tasks: { open: 0 },
    })
    expect(status).not.toHaveProperty("definitionsAtLeast")
    expect(sentTo(STATISTICS)).toBe(0)
    expect(cluster.unanswered).toEqual([])
  })
})

describe("the web app's verdict feed on a cluster past 10,000 processes", () => {
  it.each([
    [0, "ok"],
    [3, "warning"],
    [60, "critical"],
  ] as const)(
    "judges from %i open incidents as engine_status does: %s, the 20 pages read once for both",
    async (open, verdict) => {
      await countingCluster(open)
      const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

      const judged = await server.verdict()
      const status = await server.status()

      expect(judged).toEqual({ status: verdict })
      expect(status).toMatchObject({ status: verdict, definitionsAtLeast: true })
      expect(sentTo(STATISTICS)).toBe(20)
      expect(cluster.unanswered).toEqual([])
    },
  )
})

describe("the views of the list of processes, which fail past 10,000 processes", () => {
  it("find the failure on the list's floor for 30 s and send none of the 20 pages within them", async () => {
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)
    const screen = () => server.read(ENGINE_SCREEN_PROCESSES_DATA, {})

    await expect(screen()).rejects.toThrow(PAST_THE_CAP)
    expect(sentTo(STATISTICS)).toBe(20)
    await expect(screen()).rejects.toThrow(PAST_THE_CAP)
    await expect(server.read(ENGINE_COCKPIT_OVERVIEW_DATA, {})).rejects.toThrow(PAST_THE_CAP)
    await expect(server.read(ENGINE_HEALTH_DATA, {})).rejects.toThrow(PAST_THE_CAP)
    expect(sentTo(STATISTICS)).toBe(20)

    vi.setSystemTime(Date.now() + SCREEN_FLOOR_MS)
    await expect(screen()).rejects.toThrow(PAST_THE_CAP)
    expect(sentTo(STATISTICS)).toBe(40)
  })

  it("keep no other failure: a statistics page that fails is read again on the next call", async () => {
    await countingCluster(0, 19)
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)
    const screen = () => server.read(ENGINE_SCREEN_PROCESSES_DATA, {})

    await expect(screen()).rejects.not.toThrow(PAST_THE_CAP)
    expect(sentTo(STATISTICS)).toBe(20)
    await expect(screen()).rejects.not.toThrow(PAST_THE_CAP)
    expect(sentTo(STATISTICS)).toBe(40)
  })
})

describe("the web app's engine screen feed past 10,000 processes", () => {
  /** The text of a failed call's result, as `c8StatusServer` throws it. */
  const ledBy = (code: string) =>
    new RegExp(`"text":"\\[${code}\\] The cluster holds more than 10,000 processes`)

  it("leads the cap's failure with a code of its own, where the model's screen keeps the contract's", async () => {
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    await expect(server.read(ENGINE_SCREEN_PROCESSES_DATA, {})).rejects.toThrow(
      ledBy("PAST_THE_CAP"),
    )
    await expect(server.read(ENGINE_GET_SCREEN, { screen: "engine" })).rejects.toThrow(
      ledBy("unexpectedResponse"),
    )
  })

  it("leads any other failure with the contract's", async () => {
    await countingCluster(0, 19)
    const server = c8StatusServer(ENGINE, `${cluster.origin}/v2`)

    await expect(server.read(ENGINE_SCREEN_PROCESSES_DATA, {})).rejects.toThrow(
      /"text":"\[engineFailure\] /,
    )
  })
})
