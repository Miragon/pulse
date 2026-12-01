// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { LandingChooser } from "./cockpit-app/landing.js"
import { ProcessDefinitionsTable } from "./cockpit-dashboard/definitions-table.js"
import {
  UNJUDGED_HEALTH,
  UNJUDGED_INCIDENTS,
  UNJUDGED_OVERVIEW,
} from "./cluster-unjudged.test-support.js"
import { EngineHealthVerdict } from "./engine-health.js"
import { IncidentsDashboard } from "./incidents-dashboard/view.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { EngineHealthData, IncidentsDashboardData } from "../view-models.js"

/**
 * The overview and the incidents of a Camunda 8 cluster that lists no process to the server (#767,
 * slice C2), none deployed or a client without read rights, over the builders' answers
 * (cluster-unjudged.test-support.ts): no verdict, and no count shown as a 0. Its tiles say "—",
 * its processes table why it is empty instead of "none deployed yet", its landing row that there
 * is no process to judge instead of "empty", the view's context names no count, and its incidents'
 * bar and list say why they count none instead of "0 open" and "no open incidents".
 */

afterEach(cleanup)

const INCIDENTS: IncidentsDashboardData = {
  ...UNJUDGED_INCIDENTS,
  fetchedAt: "2026-11-30T12:00:00Z",
}

const HEALTH: EngineHealthData = {
  ...UNJUDGED_HEALTH,
  statusRule: "From the cluster's open incidents as exported.",
  fetchedAt: "2026-11-30T12:00:00Z",
}

let tools: Record<string, unknown>
beforeAll(async () => {
  tools = {
    [ENGINE_WIDGET_ACTIONS_DATA]: await widgetActionsFeedFor("read-only"),
    [ENGINE_HEALTH_DATA]: () => HEALTH,
    [ENGINE_COCKPIT_OVERVIEW_DATA]: () => UNJUDGED_OVERVIEW,
  }
})

function renderOn(node: React.ReactNode, locale = "en") {
  const contexts: string[] = []
  render(
    <LocaleProvider locale={locale}>
      <TestViewHost
        tools={tools}
        client={createTestQueryClient()}
        locale={locale}
        onModelContext={(text) => contexts.push(text)}
      >
        {node}
      </TestViewHost>
    </LocaleProvider>,
  )
  return contexts
}

describe("the overview of a cluster that lists no process", { timeout: 15_000 }, () => {
  it("shows its counts as unknown, never 0, and names none in the view's context", () => {
    const contexts = renderOn(<EngineHealthVerdict data={HEALTH} engine="c8" dialect="c8" />)
    const tiles = screen.getByRole("group", { name: "Health" })
    for (const label of [
      "Running instances",
      "Open incidents",
      "Affected activities",
      "Affected processes",
    ]) {
      const value = within(tiles).getByText(label).closest("[data-slot=kpi-label]")
      expect(value?.nextElementSibling?.textContent, label).toBe("—")
    }
    expect(tiles.textContent).not.toMatch(/\d/)
    // Neither the day's starts and ends nor the action that opens incidents it may not hold.
    expect(screen.queryByText(/Started and completed/)).toBeNull()
    expect(screen.queryByRole("button", { name: "View incidents" })).toBeNull()
    const context = contexts.at(-1) ?? ""
    for (const fact of ["openRootIncidents=", "runningInstances=", "affectedDefinitions="]) {
      expect(context, fact).not.toContain(fact)
    }
  })

  it("says why its processes table is empty, with no count of deployed processes", async () => {
    renderOn(<ProcessDefinitionsTable data={UNJUDGED_OVERVIEW} engine="c8" />)
    expect(
      await screen.findByText("No process to show: none deployed, or Pulse may not read them."),
    ).toBeTruthy()
    expect(screen.queryByText(/No process deployed yet/)).toBeNull()
    expect(screen.queryByText(/deployed ·/)).toBeNull()
  })

  it("says so in German", async () => {
    renderOn(<ProcessDefinitionsTable data={UNJUDGED_OVERVIEW} engine="c8" />, "de")
    expect(
      await screen.findByText(
        "Kein Prozess zu zeigen: keiner bereitgestellt, oder Pulse darf sie nicht lesen.",
      ),
    ).toBeTruthy()
  })

  it.each([
    ["en", "no process to judge"],
    ["de", "kein Prozess zu beurteilen"],
  ])(
    "its landing row says there is no process to judge, never empty (%s)",
    async (locale, words) => {
      renderOn(
        <LandingChooser engines={[{ id: "c8", dialect: "c8" }]} onEnterEngine={() => {}} />,
        locale,
      )
      expect(
        await screen.findByRole("button", { name: new RegExp(`^c8\\s*,\\s*${words}$`) }),
      ).toBeTruthy()
    },
  )

  it.each([
    [
      "en",
      "No process to count: none deployed, or Pulse may not read them",
      "No incidents to show: no process is deployed, or Pulse may not read the processes.",
    ],
    [
      "de",
      "Kein Prozess zu zählen: keiner bereitgestellt, oder Pulse darf sie nicht lesen",
      "Keine Incidents zu zeigen: kein Prozess bereitgestellt, oder Pulse darf die Prozesse nicht lesen.",
    ],
  ])("its incidents say why they count none, never 0 open (%s)", async (locale, bar, list) => {
    renderOn(<IncidentsDashboard data={INCIDENTS} engine="c8" dialect="c8" />, locale)
    expect(await screen.findByText(bar)).toBeTruthy()
    expect(await screen.findByText(list)).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("c8 · Incidents")
    expect(document.body.textContent).not.toMatch(/\b0\b/)
    expect(screen.queryByText(/No open incidents|Keine offenen Incidents/)).toBeNull()
  })
})
