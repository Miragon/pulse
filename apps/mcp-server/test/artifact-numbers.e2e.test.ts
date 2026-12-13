import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { NOW } from "./engine-goldens/goldens.js"
import { type MediumEngines, startMediumEngines } from "./engine-goldens/medium-engines.js"
import { mediumRoutes } from "./engine-goldens/medium-routes.js"
import { MediumWorld } from "./engine-goldens/medium-world.js"

/**
 * The numbers of a Claude artifact on Pulse are the cockpit's (#668, "its numbers match the
 * cockpit's process detail"): what the template's process dashboard (templates/claude-artifact)
 * reads in its calls, `engine_process_stats` and `engine_activity_counts`, read through the real
 * app over MCP as the page reads them, against what the cockpit's process detail shows of the same
 * process (`engine_open_cockpit`'s start data, its "Running" per element, its instance list's
 * count with incident) and the web app's process screen (`engine_get_screen`, a version each), on
 * the medium engine of the request-count golden (medium-world.ts) under the goldens' fixed clock.
 * Two processes: a caller in three versions whose call activity holds copies of the called
 * instances' incidents, and the called `billing`, which holds their root incidents. The history's
 * numbers (per day, the durations, the end events) are held against the engine's own rows on real
 * engines (engine-connector's c7-runtime.engine.test.ts, process-numbers.test-support.ts).
 */

const ENGINE = "prod-1"
/** process-01 to process-04, the first and the fourth calling billing, and billing itself. */
const world = new MediumWorld({ keys: 4 })
const CALLER = "process-04"

let engines: MediumEngines
let server: BootedServer

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  engines = await startMediumEngines({ [ENGINE]: mediumRoutes(world) })
  server = await bootServer({
    env: {
      ENGINES_JSON: JSON.stringify({
        profiles: { [ENGINE]: { url: engines.urlOf(ENGINE), flavor: "cibseven" } },
      }),
      TZ: "UTC",
    },
  })
})

afterAll(async () => {
  await server?.close()
  await engines?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** A tool's structured answer; a failed call fails the test, naming the tool and its text. */
async function read<T>(tool: string, args: Record<string, unknown>): Promise<T> {
  const result = await server.client.callTool({ name: tool, arguments: args })
  const text = (result.content as Array<{ text?: string }> | undefined)?.[0]?.text
  expect(result.isError, `${tool} failed: ${text}`).not.toBe(true)
  return (result.structuredContent ?? JSON.parse(text ?? "null")) as T
}

/** What one element shows: its tokens, its root incidents, its copies. */
interface Badge {
  running: number
  incidents: number
  incidentsInCalledInstances: number
}

/**
 * An activity's figures, its jobs without retries and open user tasks too, as the cockpit's Running
 * lists them (its open user tasks since #941).
 */
interface Figures extends Badge {
  activityId: string
  failedJobs: number
  openTasks: number | null
}

interface Stats {
  now: {
    running: number
    incidents: number
    withIncident: number
    failedJobs: number
    openTasks: number
  }
}

interface Counts {
  definitionId: string
  version: number
  versionsCounted: number
  activities: (Figures & { openTasks: number })[]
  decorations: { elementId: string; counts: { kind: string; count: number }[] }[]
}

interface Detail {
  runningInstances: number
  incidentCount: number
  failedJobs: number
  diagramVersion: number
  diagramDefinitionId: string | null
  activities: { activityId: string; incidentCount: number }[]
}

interface Screen {
  data: {
    versions: { running: number; withIncident: number }[]
    badges: (Badge & { elementId: string })[]
  }
}

/** The dashboard's reads, as the template's src/data/process-dashboard.ts makes them. */
const dashboardOf = async (key: string) => ({
  stats: await read<Stats>("engine_process_stats", {
    processDefinitionKey: key,
    bucket: "day",
    timeZone: "UTC",
  }),
  counts: await read<Counts>("engine_activity_counts", { processDefinitionKey: key }),
})

const sum = <T>(rows: readonly T[], pick: (row: T) => number) =>
  rows.reduce((total, row) => total + pick(row), 0)

const figuresOf = (rows: readonly Figures[]) =>
  rows
    .map((row) => ({
      activityId: row.activityId,
      running: row.running,
      incidents: row.incidents,
      incidentsInCalledInstances: row.incidentsInCalledInstances,
      failedJobs: row.failedJobs,
      openTasks: row.openTasks,
    }))
    .sort((a, b) => (a.activityId < b.activityId ? -1 : 1))

/** The badges a diagram draws, per element, as the screen's badges name them. */
const drawnOf = (decorations: Counts["decorations"]) =>
  decorations
    .map(({ elementId, counts }) => {
      const of = (kind: string) => counts.find((count) => count.kind === kind)?.count ?? 0
      return {
        elementId,
        running: of("running"),
        incidents: of("incidents"),
        incidentsInCalledInstances: of("incidentsInCalledInstances"),
      }
    })
    .filter((badge) => badge.running + badge.incidents + badge.incidentsInCalledInstances > 0)
    .sort((a, b) => (a.elementId < b.elementId ? -1 : 1))

const badgesOf = (badges: readonly (Badge & { elementId: string })[]) =>
  badges
    .map(({ elementId, running, incidents, incidentsInCalledInstances }) => ({
      elementId,
      running,
      incidents,
      incidentsInCalledInstances,
    }))
    .filter((badge) => badge.running + badge.incidents + badge.incidentsInCalledInstances > 0)
    .sort((a, b) => (a.elementId < b.elementId ? -1 : 1))

/** The badges of several screens summed per element, as one diagram would draw them all. */
const summedBadgesOf = (screens: readonly Screen[]) => {
  const summed = new Map<string, Badge & { elementId: string }>()
  for (const badge of screens.flatMap((screen) => screen.data.badges)) {
    const {
      running = 0,
      incidents = 0,
      incidentsInCalledInstances = 0,
    } = summed.get(badge.elementId) ?? {}
    summed.set(badge.elementId, {
      elementId: badge.elementId,
      running: running + badge.running,
      incidents: incidents + badge.incidents,
      incidentsInCalledInstances: incidentsInCalledInstances + badge.incidentsInCalledInstances,
    })
  }
  return badgesOf([...summed.values()])
}

describe.each([CALLER, "billing"])("the process dashboard of %s", (key) => {
  it("shows the cockpit process detail's key figures, every version", async () => {
    const { stats, counts } = await dashboardOf(key)
    const cockpit = await read<{ start: { data: Detail } }>("engine_open_cockpit", {
      view: "process-detail",
      processDefinitionKey: key,
    })
    const detail = cockpit.start.data
    const instances = await read<{ withIncidentCount: number }>("engine_process_instances_data", {
      processDefinitionKey: key,
    })
    const tasks = await read<{ totalCount: number }>("engine_list_tasks", {
      processDefinitionKey: key,
      maxResults: 1,
    })
    expect(stats.now).toMatchObject({
      running: detail.runningInstances,
      incidents: detail.incidentCount,
      failedJobs: detail.failedJobs,
      withIncident: instances.withIncidentCount,
      openTasks: tasks.totalCount,
    })
    // The world holds something of each, so a figure read as 0 by one side shows.
    expect(stats.now.running).toBeGreaterThan(0)
    expect(
      stats.now.incidents + sum(counts.activities, (row) => row.incidentsInCalledInstances),
    ).toBeGreaterThan(0)
    expect({ version: counts.version, definitionId: counts.definitionId }).toEqual({
      version: detail.diagramVersion,
      definitionId: detail.diagramDefinitionId,
    })
  })

  it("counts each activity as the cockpit's Running and its incidents by activity", async () => {
    const { stats, counts } = await dashboardOf(key)
    const running = await read<{ activities: Figures[] }>("engine_activity_statistics_data", {
      processDefinitionKey: key,
      source: "runtime",
    })
    const cockpit = await read<{ start: { data: Detail } }>("engine_open_cockpit", {
      view: "process-detail",
      processDefinitionKey: key,
    })
    expect(figuresOf(counts.activities)).toEqual(figuresOf(running.activities))
    const own = counts.activities
      .filter((row) => row.incidents > 0)
      .map((row) => [row.activityId, row.incidents] as const)
    const listed = cockpit.start.data.activities.map(
      (row) => [row.activityId, row.incidentCount] as const,
    )
    expect(new Map(own)).toEqual(new Map(listed))
    // The tiles and the rows count the same root incidents and tasks.
    expect(sum(counts.activities, (row) => row.incidents)).toBe(stats.now.incidents)
    expect(sum(counts.activities, (row) => row.openTasks)).toBe(stats.now.openTasks)
  })

  it("draws the web app process screen's badges and counts, a version each and every version summed", async () => {
    const { stats, counts } = await dashboardOf(key)
    const versions = world.versionsOf(key).map((version) => version.version)
    expect(counts.versionsCounted).toBe(versions.length)
    const latest = await read<Screen>("engine_get_screen", {
      screen: "process",
      processDefinitionKey: key,
    })
    expect(sum(latest.data.versions, (version) => version.running)).toBe(stats.now.running)
    expect(sum(latest.data.versions, (version) => version.withIncident)).toBe(
      stats.now.withIncident,
    )
    expect(badgesOf(latest.data.badges).length).toBeGreaterThan(0)
    // A version on its own diagram, `engine_activity_counts` with `version`, is the screen of
    // that version.
    const screens: Screen[] = []
    for (const version of versions) {
      const own = await read<Counts>("engine_activity_counts", {
        processDefinitionKey: key,
        version,
      })
      const screen = await read<Screen>("engine_get_screen", {
        screen: "process",
        processDefinitionKey: key,
        version,
      })
      expect(drawnOf(own.decorations), `version ${String(version)}`).toEqual(
        badgesOf(screen.data.badges),
      )
      screens.push(screen)
    }
    // The badges the dashboard draws, its call without `version`: every version summed onto the
    // latest diagram, each element the sum of what the version screens show there (the world's
    // versions hold the same elements and no collapsed subprocess, so nothing rolls up apart).
    const drawn = drawnOf(counts.decorations)
    expect(drawn).toEqual(summedBadgesOf(screens))
    expect(sum(drawn, (badge) => badge.incidents)).toBe(stats.now.incidents)
    expect(sum(drawn, (badge) => badge.running)).toBe(sum(counts.activities, (row) => row.running))
  })
})
