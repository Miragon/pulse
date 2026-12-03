/**
 * The runtime the cockpit's process of a Camunda 8 cluster reads through (#767, the follow-up of
 * #823): ONE per call. Its parts (the process screen, the engine's processes, the scan of its key,
 * its diagram, its counts per element and an undivided container's own incidents) each stand on a
 * floor of their own and, where it holds no answer, read through the call's runtime, whose caches
 * (the cluster's version, the versions its incidents fall in, the diagrams) they share: a runtime
 * each read a version by key two or three times a call and sent the version search twice.
 */

import { describe, expect, it, vi } from "vitest"
import type { DefinitionId, ProcessRuntime } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_OPEN_COCKPIT, ENGINE_PROCESS_INCIDENTS_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

/**
 * The kit's world with every container that holds an incident left undivided, so the view reads a
 * container's own incidents too (`raisedCount`, by its element), each search logged in `searched`.
 */
function undividedWorld(searched: string[]): ProcessRuntime {
  const world = worldRuntime()
  const undivided = (id: DefinitionId) =>
    world.getElementStatistics(id).then((rows) =>
      rows.map((one) =>
        one.incidents + one.incidentsInCalledInstances > 0
          ? {
              ...one,
              incidents: one.incidents + one.incidentsInCalledInstances,
              incidentsInCalledInstances: 0,
              undivided: true as const,
            }
          : one,
      ),
    )
  return worldRuntime({
    getElementStatistics: undivided,
    searchIncidents: (filter, page) => {
      searched.push(filter.elementId === undefined ? "incidents" : `own:${filter.elementId}`)
      return world.searchIncidents(filter, page)
    },
  })
}

describe("the runtime the process of a Camunda 8 cluster reads through", () => {
  it.each([
    ["the process feed", ENGINE_PROCESS_INCIDENTS_DATA, {}],
    ["engine_open_cockpit's process view", ENGINE_OPEN_COCKPIT, { view: "process-detail" }],
  ])("is one per call: %s", async (_, tool, args) => {
    const searched: string[] = []
    const built = vi.fn(() => undividedWorld(searched))
    const server = clusterServer(built)
    const asked = { ...args, processDefinitionKey: "pulse-dispatch" }
    const answer = await server.result(tool, asked)
    expect(answer.isError, JSON.stringify(answer)).not.toBe(true)
    // Every part read: the scan, the newest incidents of the counts, a container's own.
    expect(searched).toContain("incidents")
    expect(searched.some((read) => read.startsWith("own:"))).toBe(true)
    expect(built).toHaveBeenCalledTimes(1)
    // Within the floors' 30 s the parts answer from them: the next call reads nothing again.
    searched.length = 0
    await server.result(tool, asked)
    expect(searched).toEqual([])
    expect(built).toHaveBeenCalledTimes(2)
  })
})
