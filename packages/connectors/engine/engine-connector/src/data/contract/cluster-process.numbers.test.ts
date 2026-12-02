/**
 * The same numbers on both surfaces (D2): the cockpit's process on a Camunda 8 cluster (#767, slice
 * C4) shows what the web app's screens show of the process over the same reads. c8-core's recorded
 * screen engine (`C8_SCREEN_ENGINE`, recorded from the kit's world on a cluster) served on loopback
 * and read over the server's own wire: pulse-order's two versions, whose process screens the
 * recording holds at its latest version and at version 1, and pulse-dispatch, whose call activity
 * waits for the incident of the instance it called. The process's running instances are its
 * process screen's versions' summed, its diagram the screen's latest version, its counts per
 * element the badges the screen draws on each version, summed (as `engine_activity_counts` gives
 * them), its incidents per activity (#767 C7) the incidents those badges hold raised at each element,
 * never a called instance's at the call activity, and its open incidents the engine screen's row
 * of it. The recording holds no search of a process's incidents, so the scan beside them and each
 * element's latest incident are unread: enrichments, the process's latest incident null and its
 * count the list's alone.
 */

import { afterEach, describe, expect, it } from "vitest"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { EngineScreenData, ProcessScreenData } from "@miragon/pulse-screens"
import { ENGINE_PROCESS_INCIDENTS_DATA, ENGINE_SCREEN_PROCESS_DATA } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  bootRecorded,
  RECORDED_C8,
  recordedEngines,
} from "../../tools/test-support/recorded-screens.js"
import type { ProcessElementCounts, ProcessIncidentsData } from "../../view-models.js"

afterEach(async () => {
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

const EXPECTED = C8_SCREEN_ENGINE.expected as Record<
  "process" | "olderVersion" | "callingProcess",
  ProcessScreenData
> & { engine: EngineScreenData }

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
    ["pulse-order", [EXPECTED.process, EXPECTED.olderVersion]],
    ["pulse-dispatch", [EXPECTED.callingProcess]],
  ] as const)("%s", async (process, screens) => {
    const { call } = await bootRecorded(RECORDED_C8)

    const [route, screen] = await Promise.all([
      call(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: process }),
      call(ENGINE_SCREEN_PROCESS_DATA, { process }),
    ])
    const data = feedPayload<ProcessIncidentsData>(route)
    const shown = feedPayload<ProcessScreenData>(screen)

    const [latest] = screens
    const row = EXPECTED.engine.processes.find(({ bpmnProcessId }) => bpmnProcessId === process)
    expect(shown.versions).toStrictEqual(latest.versions)
    expect(data).toMatchObject({
      processDefinitionKey: process,
      diagramVersion: latest.selected?.version,
      diagramDefinitionId: latest.selected?.id,
      runningInstances: latest.versions.reduce((sum, { running }) => sum + running, 0),
      incidentCount: row?.incidents,
      failedJobs: null,
      latestIncident: null,
    })
    expect(figuresOf(data.elements)).toStrictEqual(summed(...screens))
    expect(data.activities?.map((a) => [a.activityId, a.incidentCount])).toEqual(
      raisedOf(summed(...screens)),
    )
    expect(data.elements).toMatchObject({
      definitionId: latest.selected?.id,
      version: latest.selected?.version,
      versionsCounted: latest.versions.length,
    })
  })
})
