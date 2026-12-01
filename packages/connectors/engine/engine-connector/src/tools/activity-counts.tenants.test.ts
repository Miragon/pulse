/**
 * `engine_activity_counts` on a Camunda 8 cluster where a key runs in more than one tenant (#767,
 * slice B2), over the kit's fake engine on a camunda8 profile: without `tenantId` the counts fold
 * every tenant's versions, the same numbers as the web app's process screen of each tenant and
 * version summed (D2, `engine_get_screen`); with it they count that tenant alone, its latest
 * incidents searched in its own versions, so another tenant's newer incidents never push them out
 * of the newest 200, as Camunda 7 scans the tenant alone.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { WORLD_ELEMENT, WORLD_PROCESS } from "@miragon/pulse-engine-core/testing"
import type { ElementBadgeData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { clusterServer } from "./test-support/cluster-counts.js"
import { type LabelRun, tenantCountsWorld } from "./test-support/tenant-counts-world.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

type Figures = Record<string, readonly [number, number, number | null]>

/** Badges or rows summed per element, an undivided one's split unknown (engine-core's rule). */
function summed(badges: readonly ElementBadgeData[]): Figures {
  const figures: Record<string, [number, number, number | null]> = {}
  for (const { elementId, running, incidents, incidentsInCalledInstances: called } of badges) {
    const [known, held, apart] = figures[elementId] ?? [0, 0, 0]
    const split = apart !== null && called !== null
    figures[elementId] = [
      known + running,
      split ? held + incidents : held + incidents + (apart ?? 0) + (called ?? 0),
      split ? apart + called : null,
    ]
  }
  return figures
}

const figuresOf = ({ activities }: ActivityCountsData): Figures =>
  summed(activities.map(({ activityId, ...row }) => ({ elementId: activityId, ...row })))

const LABEL = WORLD_PROCESS.label

describe("engine_activity_counts over a key that runs in more than one tenant", () => {
  const runs: readonly LabelRun[] = [
    { version: "north/label@1", withIncident: true },
    { version: "south/label@1", withIncident: false },
    { version: "south/label@2", withIncident: true },
    { version: "south/label@2", withIncident: false },
  ]

  it("folds every tenant's versions into the process screens of each tenant and version, summed", async () => {
    const { counts, screen } = clusterServer(runtime, { world: tenantCountsWorld(runs) })

    const every = await counts({ processDefinitionKey: LABEL })

    const tenants = every.tenants ?? []
    const badges: ElementBadgeData[] = []
    for (const tenant of tenants) {
      const scope = tenant === null ? {} : { tenantId: tenant }
      const latest = await screen({ processDefinitionKey: LABEL, ...scope })
      for (const { definition } of latest.versions) {
        const shown = await screen({
          processDefinitionKey: LABEL,
          ...scope,
          version: definition.version,
        })
        badges.push(...shown.badges)
      }
    }
    expect(tenants).toStrictEqual([null, "pulse-north", "pulse-south"])
    expect(every.versionsCounted).toBe(4)
    expect(figuresOf(every)).toStrictEqual(summed(badges))
    expect(figuresOf(every)).toStrictEqual({ [WORLD_ELEMENT.renderLabel]: [2, 3, 0] })
  })

  it("searches a tenant's latest incidents in its own versions, past another tenant's newer 200", async () => {
    const newer = Array.from({ length: 200 }, (): LabelRun => ({
      version: "north/label@1",
      withIncident: true,
      raisedAt: "2026-11-30T12:00:00.000Z",
    }))
    const world = tenantCountsWorld([...newer, ...runs])
    const { asked, counts } = clusterServer(runtime, { world })

    const south = await counts({ processDefinitionKey: LABEL, tenantId: "pulse-south" })

    const own = world.incidents.find(
      ({ incident }) => incident.definition.tenantId === "pulse-south",
    )
    const render = south.activities.find(
      ({ activityId }) => activityId === WORLD_ELEMENT.renderLabel,
    )
    expect(render).toMatchObject({ running: 2, incidents: 1 })
    expect(render?.latestIncident).toStrictEqual({
      message: own?.incident.message,
      at: own?.incident.createdAt,
    })
    expect(asked.incidents).toStrictEqual([
      JSON.stringify({ definitionId: own?.incident.definition.id }),
    ])
  })
})
