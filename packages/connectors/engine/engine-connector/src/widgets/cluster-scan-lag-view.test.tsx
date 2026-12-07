// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { clusterIncident, worldRuntime } from "../data/cluster-incidents.test-support.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import { clusterServer } from "../tools/test-support/cluster-server.js"
import type { CockpitDashboardData } from "../view-models.js"
import { LandingChooser } from "./cockpit-app/landing.js"
import { ProcessDefinitionsTable } from "./cockpit-dashboard/definitions-table.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"

/**
 * A Camunda 8 cluster whose incident scan runs ahead of its list of processes (#767, slice C2):
 * the two stand on floors of their own and a cluster's searches lag, so the list may count no
 * incident of a process the scan holds one of. Over the builders' answers (clusterServer), the
 * landing row and the overview's table count as the verdict beside them judges: a lower bound
 * (`≥ 1`), never "no incidents" beside a warning dot.
 */

afterEach(cleanup)

/** The builders' answers over a cluster whose list counts no incident and whose scan holds one. */
async function lagging() {
  const definitions = (await worldRuntime().listDefinitions()).map((process) => ({
    ...process,
    incidents: 0,
    withIncident: 0,
  }))
  const order = definitions.find(({ latest }) => latest.bpmnProcessId === "pulse-order")
  const incident = { ...clusterIncident(0), definition: order!.latest }
  const server = clusterServer(() =>
    worldRuntime({
      listDefinitions: () => Promise.resolve(definitions),
      searchIncidents: () => Promise.resolve({ items: [incident] }),
    }),
  )
  const [overview, health] = await Promise.all([
    server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
    server.call(ENGINE_HEALTH_DATA),
  ])
  return { overview: overview as unknown as CockpitDashboardData, health }
}

async function renderOn(node: (overview: CockpitDashboardData) => React.ReactNode, locale = "en") {
  const { overview, health } = await lagging()
  const tools = {
    [ENGINE_WIDGET_ACTIONS_DATA]: await widgetActionsFeedFor("read-only"),
    [ENGINE_HEALTH_DATA]: () => health,
    [ENGINE_COCKPIT_OVERVIEW_DATA]: () => overview,
  }
  const view = render(
    <LocaleProvider locale={locale}>
      <TestViewHost tools={tools} client={createTestQueryClient()} locale={locale}>
        {node(overview)}
      </TestViewHost>
    </LocaleProvider>,
  )
  return { ...view, health }
}

describe("a cluster whose scan runs ahead of its list", { timeout: 15_000 }, () => {
  it.each([
    ["en", "incidents"],
    ["de", "Incidents"],
  ])(
    "its landing row counts the scanned incident beside the warning (%s)",
    async (locale, words) => {
      const { container, health } = await renderOn(
        () => <LandingChooser engines={[{ id: "c8", dialect: "c8" }]} onEnterEngine={() => {}} />,
        locale,
      )
      expect(health.status).toBe("warning")
      // A lower bound (`≥ 1`, its space a narrow one), never "no incidents".
      const row = await screen.findByRole("button", {
        name: new RegExp(`^c8\\s*,\\s*≥\\s1 ${words}$`, "u"),
      })
      expect(row).toBeTruthy()
      expect(container.querySelector("[data-part=verdict]")?.className).toContain("bg-warning")
    },
  )

  it("its overview's table counts the process at least its scanned incident", async () => {
    await renderOn((overview) => <ProcessDefinitionsTable data={overview} engine="c8" />)
    const table = await screen.findByRole("table")
    const row = within(table)
      .getAllByRole("row")
      .find((one) => one.textContent?.includes("pulse-order"))
    // Its jobs without retries read, as the scan holds an incident of it (#841 J5): never a 0
    // unread beside an open incident.
    expect(row?.textContent).toMatch(/1Has jobs without retries≥\s1Has open incidents/u)
  })
})
