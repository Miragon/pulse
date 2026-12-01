// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { HistoryTimelineData } from "../view-models.js"
import { clusterHistory } from "./cluster-instance.test-support.js"
import { HistoryTimelineWidget } from "./history-timeline.js"
import { InstanceDetailWidget } from "./instance-detail.js"

/**
 * The cockpit's history of a Camunda 8 cluster's instance (#767, slice C5), rendered: the newest
 * steps of its path, with how many of all it shows (a lower bound where the cluster cut the path),
 * no Load more and no Camunda 7 history query; its state in the cluster's word. An instance the
 * cluster does not know, running or ended, is the one state of its instance and its history routes,
 * which says so and what to do, with no Try again.
 */

afterEach(cleanup)

const UNKNOWN =
  '[UNKNOWN_INSTANCE] Instance "2251799813689999" is not on engine "c8", neither running nor ended.'

function renderOn(
  node: React.ReactNode,
  tools: Record<string, unknown>,
  locale = "en",
  seen: { contexts: string[]; prompts: string[] } = { contexts: [], prompts: [] },
) {
  const calls: string[] = []
  render(
    <LocaleProvider locale={locale}>
      <TestViewHost
        tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: { allowedActions: [] }, ...tools }}
        client={createTestQueryClient()}
        locale={locale}
        onModelContext={(text) => seen.contexts.push(text)}
        onHostAction={(action) => {
          if (action.type === "callTool") calls.push(action.name)
          if (action.type === "sendFollowUp") seen.prompts.push(JSON.stringify(action))
        }}
      >
        {node}
      </TestViewHost>
    </LocaleProvider>,
  )
  return calls
}

const history = (data: HistoryTimelineData) => (
  <HistoryTimelineWidget data={data} processInstanceId="2251799813685300" engine="c8" />
)

describe("the history of a Camunda 8 cluster's instance", { timeout: 15_000 }, () => {
  it("shows the newest page of its path, says how many of all, and pages nothing", () => {
    const calls = renderOn(history(clusterHistory()), {})
    expect(screen.getByText("The newest 100 of ≥ 10,000 activities")).toBeTruthy()
    const table = screen.getByRole("region", { name: /history/i })
    expect(within(table).getAllByRole("row")).toHaveLength(101)
    expect(screen.queryByRole("button", { name: /Load more/ })).toBeNull()
    expect(calls).not.toContain("engine_query_historic_activity_instances")
    expect(screen.getByText("Running")).toBeTruthy()
  })

  it("tells the model a cut path's count as a lower bound, in its context and its hand-off", async () => {
    const seen = { contexts: [] as string[], prompts: [] as string[] }
    renderOn(history(clusterHistory()), {}, "en", seen)
    await waitFor(() => expect(seen.contexts.join("\n")).toContain("activitiesAtLeast=true"))
    const context = seen.contexts.at(-1) ?? ""
    expect(context).toContain("activities=10000")
    expect(context).toContain("newestActivitiesShown=100")
    fireEvent.click(screen.getByRole("button", { name: /^Explain timeline in chat/ }))
    expect(seen.prompts.join("\n")).toContain("activityCount=10000")
    expect(seen.prompts.join("\n")).toContain("activityCountAtLeast=true")
  })

  it("counts a whole path exactly, and names a cancelled instance's state", async () => {
    const whole: HistoryTimelineData = {
      ...clusterHistory(12),
      activities: clusterHistory().activities.slice(0, 12),
      totalActivitiesAtLeast: undefined,
    }
    delete whole.totalActivitiesAtLeast
    const ended = {
      ...whole,
      processInstance: { ...whole.processInstance!, state: "TERMINATED" },
    }
    const seen = { contexts: [] as string[], prompts: [] as string[] }
    renderOn(history(ended), {}, "en", seen)
    expect(screen.getByText("12 activities")).toBeTruthy()
    expect(screen.getByText("Cancelled")).toBeTruthy()
    await waitFor(() => expect(seen.contexts.join("\n")).toContain("activities=12"))
    expect(seen.contexts.join("\n")).not.toContain("activitiesAtLeast")
  })

  it("says an instance the cluster does not know, on its history and its instance, in en and de", async () => {
    const refusing = () => Promise.reject(new Error(UNKNOWN))
    renderOn(
      <HistoryTimelineWidget processInstanceId="2251799813689999" engine="c8" title="History" />,
      { [ENGINE_HISTORY_TIMELINE_DATA]: refusing },
    )
    expect(await screen.findByText("Instance …13689999 isn't on c8")).toBeTruthy()
    expect(
      screen.getByText(
        "The engine holds no instance with this ID, running or ended. Check the ID.",
      ),
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull()
    cleanup()
    renderOn(
      <InstanceDetailWidget processInstanceId="2251799813689999" engine="c8" dialect="c8" />,
      { [ENGINE_INSTANCE_DETAIL_DATA]: refusing },
      "de",
    )
    expect(await screen.findByText("Instanz …13689999 gibt es auf c8 nicht")).toBeTruthy()
    expect(
      screen.getByText(
        "Die Engine kennt keine Instanz mit dieser ID, weder laufend noch beendet. Prüf die ID.",
      ),
    ).toBeTruthy()
  })
})
