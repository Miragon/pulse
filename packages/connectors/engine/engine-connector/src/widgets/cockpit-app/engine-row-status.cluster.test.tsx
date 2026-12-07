// @vitest-environment happy-dom
/**
 * A Camunda 8 cluster's row on the landing counts its jobs without retries (#841, slice J5): where
 * its processes hold no open root incident yet (a cluster exports its jobs and incidents apart),
 * the row names the jobs without retries its overview counts, a lower bound (`≥ n`) where the
 * cluster stopped counting, in either language.
 */
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_COCKPIT_OVERVIEW_DATA, ENGINE_HEALTH_DATA } from "../../tool-names.js"
import type { CockpitDashboardData } from "../../view-models.js"
import { HEALTHY } from "../engine-health.test-support.js"
import { LandingChooser } from "./landing.js"

afterEach(cleanup)

/** Each cluster's jobs without retries, the overview's total, and whether it is a lower bound. */
const CLUSTERS: Record<string, { failedJobs: number; atLeast: boolean }> = {
  lagging: { failedJobs: 2, atLeast: false },
  capped: { failedJobs: 10_000, atLeast: true },
}

function overviewFeed(args: Record<string, unknown>): CockpitDashboardData {
  const { failedJobs, atLeast } = CLUSTERS[String(args.engine)]
  return {
    summary: {
      totalDefinitions: 1,
      totalRunningInstances: 10,
      totalFailedJobs: failedJobs,
      ...(atLeast ? { totalFailedJobsAtLeast: true as const } : {}),
      totalIncidents: 0,
    },
    definitions: [],
    engineId: String(args.engine),
  }
}

const healthFeed = (args: Record<string, unknown>) => ({
  ...HEALTHY,
  engineId: String(args.engine),
})

const TOOLS = { [ENGINE_COCKPIT_OVERVIEW_DATA]: overviewFeed, [ENGINE_HEALTH_DATA]: healthFeed }

function renderLanding(locale: string) {
  render(
    <TestViewHost tools={TOOLS} client={createTestQueryClient()} locale={locale}>
      <LandingChooser
        engines={Object.keys(CLUSTERS).map((id) => ({ id }))}
        onEnterEngine={() => {}}
      />
    </TestViewHost>,
  )
}

const row = (engine: string, words: string) =>
  screen.findByRole("button", { name: new RegExp(`^${engine}\\s*,\\s*${words}$`) })

describe("the landing's row of a cluster with jobs without retries", () => {
  it("names them, a lower bound where the cluster stopped counting", async () => {
    renderLanding("en")
    expect((await row("lagging", "2 jobs without retries")).dataset.status).toBe("failedJobs")
    await row("capped", "≥\\s10,000 jobs without retries")
  })

  it("words them in German", async () => {
    renderLanding("de")
    await row("lagging", "2 Jobs ohne Versuche")
    await row("capped", "≥\\s10\\.000 Jobs ohne Versuche")
  })
})
