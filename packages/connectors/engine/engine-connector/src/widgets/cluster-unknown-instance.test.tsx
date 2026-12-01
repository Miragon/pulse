// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import {
  TestViewHost,
  createViewQueryClient,
  type QueryClient,
} from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import { CLUSTER_INSTANCE } from "./cluster-instance.test-support.js"
import { HistoryTimelineWidget } from "./history-timeline.js"
import { InstanceDetailWidget } from "./instance-detail.js"

/**
 * An instance a Camunda 8 cluster does not know (#767, slice C5) under the view's own query client
 * (`createViewQueryClient`, TanStack's retries with their 1, 2 and 4 s backoff): the refusal
 * (`[UNKNOWN_INSTANCE]`) is one no retry changes, so its instance route, its history route and its
 * History tab read it once and say it at once, with no Try again, never after the backoff.
 */

const UNKNOWN =
  '[UNKNOWN_INSTANCE] Instance "2251799813689999" is not on engine "c8", neither running nor ended.'
const GONE = "Instance …13689999 isn't on c8"

let client: QueryClient | undefined

afterEach(async () => {
  cleanup()
  await client?.cancelQueries()
  client?.clear()
})

/** Renders `node` over the view's own query client; the calls of each tool, as they go out. */
function renderOn(node: React.ReactNode, tools: Record<string, unknown>) {
  const calls: string[] = []
  client = createViewQueryClient()
  render(
    <LocaleProvider locale="en">
      <TestViewHost
        tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: { allowedActions: [] }, ...tools }}
        client={client}
        locale="en"
        onHostAction={(action) => {
          if (action.type === "callTool") calls.push(action.name)
        }}
      >
        {node}
      </TestViewHost>
    </LocaleProvider>,
  )
  return (tool: string) => calls.filter((name) => name === tool).length
}

const refusing = () => Promise.reject(new Error(UNKNOWN))

describe("an instance the cluster does not know, under the view's own query client", () => {
  it("is its history route's one state after one read", async () => {
    const callsOf = renderOn(
      <HistoryTimelineWidget processInstanceId="2251799813689999" engine="c8" title="History" />,
      { [ENGINE_HISTORY_TIMELINE_DATA]: refusing },
    )
    // A retry would wait out its first backoff (1 s) before the state: the default 1 s is shorter.
    expect(await screen.findByText(GONE)).toBeTruthy()
    expect(callsOf(ENGINE_HISTORY_TIMELINE_DATA)).toBe(1)
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull()
  })

  it("is its instance route's one state after one read", async () => {
    const callsOf = renderOn(
      <InstanceDetailWidget processInstanceId="2251799813689999" engine="c8" dialect="c8" />,
      { [ENGINE_INSTANCE_DETAIL_DATA]: refusing },
    )
    expect(await screen.findByText(GONE)).toBeTruthy()
    expect(callsOf(ENGINE_INSTANCE_DETAIL_DATA)).toBe(1)
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull()
  })

  it("is said in its History tab after one read, where it went since the instance's read", async () => {
    const shown = { ...CLUSTER_INSTANCE, instance: { ...CLUSTER_INSTANCE.instance } }
    shown.instance.id = "2251799813689999"
    const callsOf = renderOn(
      <InstanceDetailWidget
        data={shown}
        processInstanceId={shown.instance.id}
        engine="c8"
        dialect="c8"
      />,
      { [ENGINE_INSTANCE_DETAIL_DATA]: shown, [ENGINE_HISTORY_TIMELINE_DATA]: refusing },
    )
    fireEvent.mouseDown(screen.getByRole("tab", { name: /^History/ }))
    const panel = await screen.findByRole("tabpanel", { name: /^History/ })
    expect(await screen.findByText(GONE)).toBeTruthy()
    expect(panel.textContent).toContain("Check the ID.")
    expect(callsOf(ENGINE_HISTORY_TIMELINE_DATA)).toBe(1)
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull()
  })
})
