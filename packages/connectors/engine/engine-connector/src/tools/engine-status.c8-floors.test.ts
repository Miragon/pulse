/**
 * A cluster's status where its two reads stand on floors of different ages (#767, slice B6): the
 * engine screen's list of processes, which a page reads first, and the newest incidents of the scan
 * `engine_status` reads after it. A process counts at least the incidents the scan holds of it and
 * a process the list lacks adds those it holds, each a lower bound, so the status never says fewer
 * open root incidents than its own groups; and the web app's verdict feed judges from the same
 * judgement, so the two never part.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { DefinitionSummary, ProcessRuntime } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../data/cluster-incidents.test-support.js"
import {
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

/** The kit's world before its incidents were raised: its processes listed with none. */
const quiet = (listed: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[]) =>
  worldRuntime({
    listDefinitions: () =>
      worldRuntime()
        .listDefinitions()
        .then((all) => listed(all.map((process) => ({ ...process, incidents: 0 })))),
    searchIncidents: () => Promise.resolve({ items: [] }),
  })

/**
 * A cluster that is `before` until `raise()`, then the kit's world with its two open incidents,
 * and the server over it.
 */
function clusterRaising(before: ProcessRuntime) {
  let runtime = before
  const server = clusterServer(() => runtime)
  return {
    server,
    raise: () => {
      runtime = worldRuntime()
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("engine_status on a cluster whose list of processes is older than its scan", () => {
  it("counts at least the incidents its scan holds, a lower bound, and judges as the verdict feed", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const { server, raise } = clusterRaising(quiet((all) => all))
    // A page reads the engine screen first: the list of processes, then without an incident.
    await server.call(ENGINE_SCREEN_PROCESSES_DATA, { engine: "c8" })
    raise()
    vi.setSystemTime(new Date("2026-11-30T12:00:05Z"))
    const status = await server.call(ENGINE_STATUS)
    expect(status).toMatchObject({
      status: "warning",
      rootIncidentsTotal: 2,
      rootIncidentsAtLeast: true,
    })
    expect(status.incidents).toHaveLength(2)
    const rows = status.definitions as { key: string; incidents: number; incidentsAtLeast?: true }[]
    expect(rows.filter(({ incidents }) => incidents > 0)).toEqual([
      expect.objectContaining({ incidents: 1, incidentsAtLeast: true }),
      expect.objectContaining({ incidents: 1, incidentsAtLeast: true }),
    ])
    const verdict = await server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: "c8" })
    expect(verdict).toEqual({ status: status.status })
  })

  it("adds the incidents of a process the list lacks yet, and calls no named key of them unknown", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const { server, raise } = clusterRaising(
      quiet((all) => all.filter(({ latest }) => latest.bpmnProcessId !== "pulse-label")),
    )
    await server.call(ENGINE_SCREEN_PROCESSES_DATA, { engine: "c8" })
    raise()
    vi.setSystemTime(new Date("2026-11-30T12:00:05Z"))
    const status = await server.call(ENGINE_STATUS)
    expect(status).toMatchObject({ rootIncidentsTotal: 2, rootIncidentsAtLeast: true })
    const named = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-label"] })
    expect(named).toMatchObject({ rootIncidentsTotal: 1, rootIncidentsAtLeast: true })
    expect(named.findings).not.toContainEqual(expect.objectContaining({ code: "UNKNOWN_KEY" }))
    const verdict = await server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: "c8" })
    expect(verdict).toEqual({ status: status.status })
  })
})
