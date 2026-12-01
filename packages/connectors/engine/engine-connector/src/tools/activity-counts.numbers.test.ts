/**
 * The same numbers on both surfaces (D2): `engine_activity_counts` on a Camunda 8 cluster (#767,
 * slice B2) counts per element what the web app's process screen draws on each version's diagram,
 * summed over the versions. c8-core's recorded screen engine (`C8_SCREEN_ENGINE`, recorded from the
 * kit's world on a cluster) served on loopback and read over the server's own wire: pulse-order's
 * two versions, whose process screens the recording holds at its latest version and at version 1,
 * and pulse-dispatch, whose call activity waits for the incident of the instance it called. The
 * recording holds no search of a process's newest incidents, so each element's latest incident is
 * unread, null, and the answer is read again on the next call: the one request the engine leaves
 * unanswered. The real cluster's latest incidents are c8-runtime.engine.test.ts's.
 */

import { afterEach, describe, expect, it } from "vitest"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { ElementBadgeData, ProcessScreenData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { bootRecorded, RECORDED_C8, recordedEngines } from "./test-support/recorded-screens.js"

afterEach(async () => {
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

const EXPECTED = C8_SCREEN_ENGINE.expected as Record<
  "process" | "olderVersion" | "callingProcess",
  ProcessScreenData
>

/** An element's counts, as a badge of the process screen gives them and a row of the counts. */
type Figures = Record<
  string,
  Pick<ElementBadgeData, "running" | "incidents" | "incidentsInCalledInstances">
>

/**
 * The badges of the screens of a process's versions, summed per element: where one is undivided,
 * every incident it holds together and the split unknown (engine-core's rule for such a row).
 */
function summed(...screens: readonly ProcessScreenData[]): Figures {
  const figures: Figures = {}
  for (const badge of screens.flatMap(({ badges }) => badges)) {
    const known = figures[badge.elementId] ?? {
      running: 0,
      incidents: 0,
      incidentsInCalledInstances: 0,
    }
    const apart = known.incidentsInCalledInstances
    const called = badge.incidentsInCalledInstances
    figures[badge.elementId] =
      apart !== null && called !== null
        ? {
            running: known.running + badge.running,
            incidents: known.incidents + badge.incidents,
            incidentsInCalledInstances: apart + called,
          }
        : {
            running: known.running + badge.running,
            incidents: known.incidents + badge.incidents + (apart ?? 0) + (called ?? 0),
            incidentsInCalledInstances: null,
          }
  }
  return figures
}

/** The rows of the counts as figures per element. */
const figuresOf = ({ activities }: ActivityCountsData): Figures =>
  Object.fromEntries<Figures[string]>(
    activities.map(({ activityId, running, incidents, incidentsInCalledInstances }) => [
      activityId,
      { running, incidents, incidentsInCalledInstances },
    ]),
  )

/** The process screen's versions as the counts name them: the latest's id and number, how many. */
const versionsOf = (screen: ProcessScreenData) => ({
  definitionId: screen.selected?.id,
  version: screen.selected?.version,
  versionsCounted: screen.versions.length,
})

describe("engine_activity_counts on the recorded cluster: the process screen's badges, summed over the versions", () => {
  it.each([
    ["pulse-order", [EXPECTED.process, EXPECTED.olderVersion]],
    ["pulse-dispatch", [EXPECTED.callingProcess]],
  ] as const)("%s", async (process, screens) => {
    const { engine, call } = await bootRecorded(RECORDED_C8)

    const counts = feedPayload<ActivityCountsData>(
      await call("engine_activity_counts", { processDefinitionKey: process }),
    )

    expect(figuresOf(counts)).toStrictEqual(summed(...screens))
    expect(counts).toMatchObject(versionsOf(screens[0]))
    for (const row of counts.activities) {
      expect(row).toMatchObject({ openTasks: null, failedJobs: null, latestIncident: null })
    }
    const unanswered = engine.unanswered.map(({ method, target, body }) => ({
      request: `${method} ${target}`,
      filter: (JSON.parse(body) as { filter?: unknown }).filter,
    }))
    const troubled = screens.some(({ versions }) => versions.some((each) => each.withIncident > 0))
    expect(unanswered).toStrictEqual(
      troubled
        ? [
            {
              request: "POST /v2/incidents/search",
              filter: { processDefinitionId: process, state: "ACTIVE" },
            },
          ]
        : [],
    )
  })
})
