/**
 * The same numbers on every surface (D2), `engine_process_stats` on a Camunda 8 cluster (#767, slice
 * B4): c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9, recorded at one instant with the tool's reads and the web app's process
 * screens) served on loopback and read over the server's own Camunda 8 wire at that instant. The
 * tool asks only what the recording answers and gives exactly the JSON it recorded; where the web
 * app shows the same number it shows it alike: running and with incident what the process screen
 * shows of each version, summed, and the open root incidents what the engine screen's list of
 * processes counts of the process (the status's `definitions`, which read that list); its open
 * user tasks, one count a tenant (#841 U4), those `engine_activity_counts` counts at its elements
 * (U3), summed. Its starts and ends per day are the cluster's counts in each window, which the real
 * cluster's suite holds to the world (c8-runtime.engine.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import type { ProcessStatsData } from "../data/process-stats-data.js"
import { c8StatusServer, NUMBERED_PROCESSES } from "../lib/core-adapter/c8-status.test-support.js"
import { ENGINE_ACTIVITY_COUNTS } from "../tool-names.js"

const { engine, asOf, expected } = C8_STATUS_ENGINE
let recorded: RecordedEngine

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
  recorded = await startRecordedEngine(C8_STATUS_ENGINE.answers)
})

afterEach(async () => {
  vi.useRealTimers()
  await recorded.close()
})

/** The open root incidents the engine screen's list counts of `key` (none where it lists none). */
function listedIncidents(key: string): number {
  const { definitions } = expected.engineStatus as {
    readonly definitions: readonly { readonly key: string; readonly incidents: number }[]
  }
  return definitions.find((definition) => definition.key === key)?.incidents ?? 0
}

describe("engine_process_stats over c8-core's recorded status engine", () => {
  it.each(NUMBERED_PROCESSES)(
    "%s: the recorded JSON, its numbers now those the web app shows",
    async (key) => {
      const server = c8StatusServer(engine, `${recorded.origin}/v2`)

      const stats = (await server.stats(key)) as ProcessStatsData
      const screen = (await server.screen(key)) as ProcessScreenData
      const counts = await server.read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
        processDefinitionKey: key,
      })

      expect(stats).toEqual(expected.processStats[key])
      expect(screen).toEqual(expected.processScreens[key])
      const sum = (count: (version: ProcessScreenData["versions"][number]) => number) =>
        screen.versions.reduce((total, version) => total + count(version), 0)
      expect(stats.now).toMatchObject({
        running: sum(({ running }) => running),
        withIncident: sum(({ withIncident }) => withIncident),
        incidents: listedIncidents(key),
        openTasks: counts.activities.reduce(
          (total, { openTasks }) => total + (openTasks ?? NaN),
          0,
        ),
      })
      expect(stats.now).not.toHaveProperty("openTasksAtLeast")
      expect(stats.versions.count).toBe(screen.versions.length)
      expect(recorded.unanswered).toEqual([])
    },
  )
})
