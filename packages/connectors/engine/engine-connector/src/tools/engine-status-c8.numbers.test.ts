/**
 * The same numbers on every surface, `engine_status`'s half on a Camunda 8 cluster (#767, slice B6):
 * c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9
 * with its two open incidents) served on loopback, read by the tool over the server's own Camunda 8
 * wire at the recording's instant. It asks only what the recording answers and gives exactly the
 * JSON the recording expects of the whole cluster and of the named processes, and the status it
 * expects at the two thresholds on the world's edge (critical from the open root incidents it
 * counts, then from one more), beside which the web app's verdict feed gives its own
 * (verdict-data-c8.numbers.test.ts), the counterpart of Camunda 7's engine-status.numbers.test.ts.
 * Its open user tasks (#841 U4) are those `engine_process_stats` counts of each process the engine
 * screen lists, summed, and of the named processes those of each named one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import type { EngineScreenData } from "@miragon/pulse-screens"
import type { ProcessStatsData } from "../data/process-stats-data.js"
import { c8StatusServer, statusOf } from "../lib/core-adapter/c8-status.test-support.js"
import { ENGINE_SCREEN_PROCESSES_DATA } from "../tool-names.js"

const { engine, asOf, byKey, expected } = C8_STATUS_ENGINE
let recorded: RecordedEngine

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
  recorded = await startRecordedEngine(C8_STATUS_ENGINE.answers)
})

afterEach(async () => {
  vi.useRealTimers()
  await recorded.close()
})

describe("engine_status over c8-core's recorded status engine", () => {
  it("asks only what the cluster answered and gives the JSON the recording expects", async () => {
    const server = c8StatusServer(engine, `${recorded.origin}/v2`)
    expect(await server.status()).toEqual(expected.engineStatus)
    expect(await server.status(byKey)).toEqual(expected.engineStatusByKey)
    expect(recorded.unanswered).toEqual([])
  })

  it("counts the open user tasks engine_process_stats counts of its processes, summed", async () => {
    const server = c8StatusServer(engine, `${recorded.origin}/v2`)
    const tasksOf = async (keys: readonly string[]) => {
      const each = await Promise.all(
        keys.map(async (key) => ((await server.stats(key)) as ProcessStatsData).now.openTasks),
      )
      return each.reduce<number>((total, open) => total + (open ?? NaN), 0)
    }
    const { processes } = await server.read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {})

    const whole = (await server.status()) as { tasks: unknown }
    const named = (await server.status(byKey)) as { tasks: unknown }

    expect(whole.tasks).toEqual({ open: await tasksOf(processes.map((p) => p.bpmnProcessId)) })
    expect(named.tasks).toEqual({ open: await tasksOf(byKey.slice(0, 1)) })
    expect(whole.tasks).toEqual({ open: 2 })
    expect(recorded.unanswered).toEqual([])
  })

  it.each(expected.atEdges.map((edge) => [edge.criticalIncidents, edge] as const))(
    "judges as the recording expects, critical from %i open root incidents on the world's edge",
    async (criticalIncidents, edge) => {
      const server = c8StatusServer(engine, `${recorded.origin}/v2`, criticalIncidents)
      expect(statusOf(await server.status())).toBe(edge.engineStatus)
      expect(recorded.unanswered).toEqual([])
    },
  )
})
