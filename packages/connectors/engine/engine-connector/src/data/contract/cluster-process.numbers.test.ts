/**
 * The same numbers on both surfaces (D2): the cockpit's process on a Camunda 8 cluster (#767, slice
 * C4) shows what the web app's screens show of the process over the same reads. c8-core's recorded
 * status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9, recorded with the
 * process screen of each version of each process) served on loopback and read over the server's own
 * wire at the recording's instant: pulse-order's two versions and pulse-dispatch, whose call
 * activity waits for the incident of the instance it called. The process's running instances are
 * its process screen's versions' summed, its diagram the screen's latest version, its counts per
 * element the badges the screen draws on each version, summed (as `engine_activity_counts` gives
 * them), its incidents per activity (#767 C7) the incidents those badges hold raised at each
 * element, never a called instance's at the call activity, its open incidents the engine screen's
 * row of it, and its latest incident the newest the scan of its key holds. The counts per element
 * read their elements' jobs without retries beside them (#841 J6), so this test moved here from
 * the recorded screen engine (`C8_SCREEN_ENGINE`), which holds no such count; that each element's
 * are the tool's and sum to the process's is cluster-element-failed-jobs.numbers.test.ts's.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { EngineScreenData, ProcessScreenData } from "@miragon/pulse-screens"
import {
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
} from "../../tool-names.js"
import type { ProcessElementCounts, ProcessIncidentsData } from "../../view-models.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  closeRecordedClusters,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

type Figures = Record<string, readonly [number, number, number | null]>

/**
 * The badges of the screens of a process's versions, summed per element: where one is undivided,
 * every incident it holds together and the split unknown (engine-core's rule for such a row).
 */
function summed(...screens: readonly ProcessScreenData[]): Figures {
  const figures: Record<string, [number, number, number | null]> = {}
  for (const badge of screens.flatMap(({ badges }) => badges)) {
    const [running, held, apart] = figures[badge.elementId] ?? [0, 0, 0]
    const called = badge.incidentsInCalledInstances
    figures[badge.elementId] =
      apart !== null && called !== null
        ? [running + badge.running, held + badge.incidents, apart + called]
        : [running + badge.running, held + badge.incidents + (apart ?? 0) + (called ?? 0), null]
  }
  return figures
}

/** The incidents raised at each element of `figures`, those that hold one, the most first. */
const raisedOf = (figures: Figures) =>
  Object.entries(figures)
    .filter(([, [, held]]) => held > 0)
    .map(([elementId, [, held]]) => [elementId, held] as const)
    .sort((left, right) => right[1] - left[1])

const figuresOf = (elements: ProcessElementCounts | null | undefined): Figures =>
  Object.fromEntries(
    (elements?.activities ?? []).map((row) => [
      row.activityId,
      [row.running, row.incidents, row.incidentsInCalledInstances] as const,
    ]),
  )

describe("the cockpit's process on the recorded cluster: the web app's screens' numbers", () => {
  it.each([
    ["pulse-order", true],
    ["pulse-dispatch", false],
  ] as const)("%s", async (process, raisesIncidents) => {
    const { engine, read } = await bootRecordedCluster()

    const [data, latest, listed] = await Promise.all([
      read<ProcessIncidentsData>(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: process }),
      read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process }),
      read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {}),
    ])
    const screens = await Promise.all(
      latest.versions.map(({ definition }) =>
        read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, {
          process,
          version: definition.version,
        }),
      ),
    )

    const row = listed.processes.find(({ bpmnProcessId }) => bpmnProcessId === process)
    expect(data).toMatchObject({
      processDefinitionKey: process,
      diagramVersion: latest.selected?.version,
      diagramDefinitionId: latest.selected?.id,
      runningInstances: latest.versions.reduce((sum, { running }) => sum + running, 0),
      incidentCount: row?.incidents,
    })
    expect(data.latestIncident !== null).toBe(raisesIncidents)
    expect(figuresOf(data.elements)).toStrictEqual(summed(...screens))
    expect(data.activities?.map((a) => [a.activityId, a.incidentCount])).toEqual(
      raisedOf(summed(...screens)),
    )
    expect(data.elements).toMatchObject({
      definitionId: latest.selected?.id,
      version: latest.selected?.version,
      versionsCounted: latest.versions.length,
    })
    expect(engine.unanswered).toEqual([])
  })
})
