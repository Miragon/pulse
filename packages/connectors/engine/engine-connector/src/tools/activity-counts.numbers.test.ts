/**
 * The same numbers on both surfaces (D2): `engine_activity_counts` on a Camunda 8 cluster (#767,
 * slice B2) counts per element what the web app's process screen draws on each version's diagram,
 * summed over the versions. c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world
 * on camunda/camunda:8.10.9, recorded with each process's counts per element and the process
 * screen of each of its versions) served on loopback and read over the server's own wire at the
 * recording's instant: pulse-order's two versions, the newest incident raised at its charge that
 * element's latest, and pulse-dispatch, whose call activity waits for the incident of the instance
 * it called, whose message is the called process's and so unread. The counts read their elements'
 * jobs without retries beside them (#841 J6), so they moved here from the recorded screen engine
 * (`C8_SCREEN_ENGINE`), which holds no such count; their sums are
 * data/contract/cluster-element-failed-jobs.numbers.test.ts's, their open user tasks (#841 U3) the
 * instances' waits of data/contract/cluster-element-open-tasks.numbers.test.ts. The real
 * cluster's counts are c8-runtime.engine.test.ts's.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { ElementBadgeData, ProcessScreenData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  closeRecordedClusters,
} from "../data/contract/recorded-cluster.test-support.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_SCREEN_PROCESS_DATA } from "../tool-names.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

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
    ["pulse-order", 2],
    ["pulse-dispatch", 1],
  ] as const)("%s", async (process, versions) => {
    const { engine, read } = await bootRecordedCluster()

    const [counts, latest] = await Promise.all([
      read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: process }),
      read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process }),
    ])
    const screens = await Promise.all(
      latest.versions.map(({ definition }) =>
        read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, {
          process,
          version: definition.version,
        }),
      ),
    )

    expect(screens).toHaveLength(versions)
    expect(figuresOf(counts)).toStrictEqual(summed(...screens))
    expect(counts).toMatchObject(versionsOf(latest))
    for (const row of counts.activities) {
      expect(row).toMatchObject({ latestIncidentInCalledInstances: null })
      // The newest incident raised at an element is read: none where it holds none.
      expect(row.latestIncident === null).toBe(row.incidents === 0)
    }
    expect(engine.unanswered).toEqual([])
  })
})
