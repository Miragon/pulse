// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { EngineDialect, InstanceDetailData } from "../view-models.js"
import {
  CALLED_INCIDENT,
  CLUSTER_INSTANCE,
  OWN_INCIDENT,
  clusterHistory,
} from "./cluster-instance.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"

/**
 * The cockpit's instance of a Camunda 8 cluster (#767, slice C5), rendered over the view model its
 * mapper gives (cluster-instance.test-support.ts) on a server beside a Camunda 7 engine, every write
 * of the admin toolset on, the cluster among the read-only engines (`engine_widget_actions_data`):
 * no write shows (cancel, suspend, retry, a variable's edit, a task's completion, though its task
 * has an id, its key), its hand-offs
 * diagnose and draft a ticket instead of planning a fix, and its model context says the cluster is
 * read-only. Its incidents count as a lower bound where the cluster cut them, a row opens nothing
 * (no incident view reads a cluster), its called instance a link of its own; it opens on the
 * incident a board's drill names, first; its version shows from its field, its waits under the
 * diagram, a diagram the cluster no longer answers in words, a value it cut off marked. Its History
 * tab reads the history feed (no Camunda 7 query) and says which of its steps it shows.
 */

afterEach(cleanup)

let tools: Record<string, unknown>
beforeAll(async () => {
  tools = {
    [ENGINE_WIDGET_ACTIONS_DATA]: {
      ...(await widgetActionsFeedFor("admin")),
      readOnlyEngines: ["c8"],
    },
    [ENGINE_INSTANCE_DETAIL_DATA]: () => CLUSTER_INSTANCE,
    [ENGINE_HISTORY_TIMELINE_DATA]: () => clusterHistory(),
  }
})

/** Where the view renders: the engine, its dialect, the incident in focus, the locale. */
interface Place {
  engine?: string
  dialect?: EngineDialect
  incidentId?: string
  locale?: string
}

function renderOn(
  data: InstanceDetailData,
  { engine = "c8", dialect = "c8", incidentId, locale = "en" }: Place = {},
) {
  const contexts: string[] = []
  const actions: Array<{ type: string; name?: string; prompt?: unknown }> = []
  const go = vi.fn<(intent: NavIntent) => void>()
  render(
    <LocaleProvider locale={locale}>
      <NavProvider value={go}>
        <TestViewHost
          tools={tools}
          client={createTestQueryClient()}
          locale={locale}
          onModelContext={(text) => contexts.push(text)}
          onHostAction={(action) => actions.push(action as (typeof actions)[number])}
        >
          <InstanceDetailWidget
            data={data}
            processInstanceId={data.instance.id}
            engine={engine}
            dialect={dialect}
            {...(incidentId === undefined ? {} : { incidentId })}
          />
        </TestViewHost>
      </NavProvider>
    </LocaleProvider>,
  )
  return { contexts, actions, go }
}

const tab = (name: RegExp) => screen.getByRole("tab", { name })
const openTab = (name: RegExp) => fireEvent.mouseDown(tab(name))

describe("the instance of a Camunda 8 cluster", { timeout: 15_000 }, () => {
  it("offers no write where the deployment offers every one, but the cluster is read-only", async () => {
    renderOn(CLUSTER_INSTANCE)
    // The gate answered: the hand-off's prompt reads it (no plan where no fix can run).
    await screen.findByRole("button", { name: /^Find cause in chat/ })
    for (const name of [/^Cancel instance$/, /^Suspend$/, /^Activate$/]) {
      expect(screen.queryByRole("button", { name })).toBeNull()
    }
    openTab(/^Variables/)
    expect(screen.queryByRole("button", { name: /^Edit / })).toBeNull()
    openTab(/^Tasks/)
    const tasks = screen.getByRole("tabpanel", { name: /^Tasks/ })
    expect(within(tasks).getByText("Approve dispatch")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Complete/ })).toBeNull()
  })

  it("on a Camunda 7 engine of the same deployment the same view offers its writes, as before", async () => {
    renderOn(
      { ...CLUSTER_INSTANCE, engineId: "prod", openTasks: [], openTaskCount: 0 },
      { engine: "prod", dialect: "c7" },
    )
    expect(await screen.findByRole("button", { name: /^Cancel instance$/ })).toBeTruthy()
  })

  it("counts its incidents as a lower bound, names its version, and opens on the incident in focus", async () => {
    const { go } = renderOn(CLUSTER_INSTANCE, { incidentId: OWN_INCIDENT.id })
    expect(screen.getByText("≥ 2 open incidents")).toBeTruthy()
    expect(within(tab(/^Incidents/)).getByText("≥ 2")).toBeTruthy()
    expect(within(tab(/^Tasks/)).getByText("≥ 1")).toBeTruthy()
    expect(screen.getByText("v3")).toBeTruthy()
    // The incident in focus first, on the tab it opens on.
    expect(tab(/^Incidents/).getAttribute("aria-selected")).toBe("true")
    const table = screen.getByRole("region", { name: "Incidents of this instance" })
    const rows = within(table).getAllByRole("row").slice(1)
    expect(rows[0]?.textContent).toContain("Charge card")
    // A row opens nothing: no incident view reads a cluster.
    fireEvent.click(rows[0])
    expect(go).not.toHaveBeenCalled()
    // Its called instance, the copy's root's, opens as a link of its own.
    fireEvent.click(
      within(table).getByRole("button", { name: /^in Activity_RenderLabel · …13685400/ }),
    )
    expect(go).toHaveBeenCalledWith({
      type: "instance-detail",
      processInstanceId: CALLED_INCIDENT.rootCause?.processInstanceId,
      label: "…13685400",
    })
  })

  it("shows its waits under the diagram, the diagram the cluster no longer answers in words", () => {
    const { go } = renderOn(CLUSTER_INSTANCE)
    expect(
      screen.getByText(
        "The engine didn't return this version's diagram. It may no longer hold the version.",
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByText("Waiting at"))
    const waits = screen.getByRole("region", { name: "Where the instance waits" })
    const [first, second] = within(waits).getAllByRole("row").slice(1)
    expect(first?.textContent).toContain("Worker task")
    expect(first?.textContent).toContain("Task type render-label · 0 retries left")
    expect(second?.textContent).toContain("User task")
    expect(second?.textContent).toContain("Unassigned · task …13685310 · priority 50")
    expect(within(second).getByText("task …13685310").title).toBe("2251799813685310")
    fireEvent.click(within(first).getByRole("button"))
    expect(go).toHaveBeenCalledWith(
      expect.objectContaining({ type: "instance-detail", processInstanceId: "2251799813685400" }),
    )
  })

  it("marks a value the cluster cut off, and counts its variables as a lower bound", () => {
    renderOn(CLUSTER_INSTANCE)
    openTab(/^Variables/)
    expect(within(tab(/^Variables/)).getByText("≥ 2")).toBeTruthy()
    const table = screen.getByRole("region", { name: "Process instance variables" })
    expect(within(table).getByText("cut off")).toBeTruthy()
  })

  it("tells the model the cluster is read-only, and hands off a diagnosis that drafts a ticket", async () => {
    const { contexts, actions } = renderOn(CLUSTER_INSTANCE)
    await waitFor(() =>
      expect(contexts.some((text) => /readOnly=true/.test(text) && /dialect="c8"/.test(text))).toBe(
        true,
      ),
    )
    expect(contexts.join("\n")).toContain("openRootIncidentsAtLeast=true")
    fireEvent.click(await screen.findByRole("button", { name: /^Find cause in chat/ }))
    const prompt = JSON.stringify(actions.find((action) => action.type === "sendFollowUp"))
    expect(prompt).toContain("This connection cannot change the engine")
    expect(prompt).not.toContain("Show me the plan")
  })

  it("reads its history from the history feed, never the Camunda 7 query, and says which steps it shows", async () => {
    const { actions } = renderOn(CLUSTER_INSTANCE)
    openTab(/^History/)
    expect(await screen.findByText("The newest 100 of ≥ 10,000 activities")).toBeTruthy()
    const called = actions.filter((action) => action.type === "callTool").map(({ name }) => name)
    expect(called).toContain(ENGINE_HISTORY_TIMELINE_DATA)
    expect(called).not.toContain("engine_query_historic_activity_instances")
  })
})
