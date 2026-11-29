// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react"
import { useRef } from "react"
import type * as Bpmn from "@miragon/pulse-ui/bpmn"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { UseBpmnViewerResult } from "@miragon/pulse-ui/bpmn"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceListCode, InstanceScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED, INSTANCE_SCREEN_FEED } from "../src/screens/instance/instance-feed.js"
import { InstanceScreen } from "../src/screens/instance/instance-screen.js"

/**
 * The tabs of the web app's instance screen where the engine cut one of the instance's lists (a
 * Camunda 8 cluster stops an instance's history at 10,000 rows, its incidents at 200, its variables
 * at 1,000; Camunda 7 its variables at 500 and its tree of called instances at 100): the tab of
 * that list counts a lower bound, every other tab its rows, as Pulse for VS Code's tabs do.
 */

// The kit's BPMN viewer draws in a real browser alone (test:web); here a canvas that draws nothing.
vi.mock("@miragon/pulse-ui/bpmn", async (original) => ({
  ...(await original<typeof Bpmn>()),
  useBpmnViewer: (): UseBpmnViewerResult => ({
    containerRef: useRef<HTMLDivElement>(null),
    height: 320,
    importError: null,
    zoomIn: () => {},
    zoomOut: () => {},
    fit: () => {},
  }),
}))

afterEach(cleanup)

const { instance } = WORLD_SCREENS

/** The feed's answer of the world's instance with `cut` the lists the engine cut. */
function cutOf(cut: readonly InstanceListCode[]): InstanceScreenData {
  return cut.length === 0 ? instance : { ...instance, truncated: true, cut }
}

async function renderScreen(feed: InstanceScreenData): Promise<void> {
  render(
    <TestViewHost
      tools={{
        [INSTANCE_SCREEN_FEED]: { ...feed, webApp: null, causes: null },
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-dispatch:1", bpmnXml: null },
      }}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <InstanceScreen engine="prod-a" instance="fake-DSP-3001" navigate={vi.fn()} onTab={vi.fn()} />
    </TestViewHost>,
  )
  await screen.findByRole("tab", { name: /^History/ })
}

const tabCount = (name: RegExp) =>
  screen.getByRole("tab", { name }).querySelector("[data-slot='tab-count'] [aria-hidden]")
    ?.textContent

const atLeast = (rows: number) => `≥\u00a0${String(rows)}`

const COUNTS = {
  history: instance.path.length,
  incidents: instance.incidents.length,
  waiting: instance.waits.length,
  variables: instance.variables.length,
}

/** Each tab's count as the screen shows it, the tab of a cut list a lower bound. */
function shown(cut: Partial<Record<keyof typeof COUNTS, true>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(COUNTS).map(([tab, rows]) => [tab, tab in cut ? atLeast(rows) : String(rows)]),
  )
}

function counts(): Record<string, string | null | undefined> {
  return {
    history: tabCount(/^History/),
    incidents: tabCount(/^Incidents/),
    waiting: tabCount(/^Waiting/),
    variables: tabCount(/^Variables/),
  }
}

describe("the tabs of an instance whose engine cut one of its lists", () => {
  it.each([
    ["its history", ["path"], { history: true }],
    ["its incidents", ["incidents"], { incidents: true }],
    ["where it waits", ["waits"], { waiting: true }],
    ["its variables", ["variables"], { variables: true }],
  ] as const)("count %s alone as a lower bound", async (_list, cut, expected) => {
    await renderScreen(cutOf(cut))
    expect(counts()).toEqual(shown(expected))
  })

  it("count every list it holds whole by its rows, and say a cut list once, under the bar", async () => {
    await renderScreen(cutOf([]))
    expect(counts()).toEqual(shown({}))
    expect(screen.queryByText("Some lists are cut off, so Pulse shows only part of them.")).toBe(
      null,
    )
    cleanup()
    await renderScreen(cutOf(["path", "variables"]))
    expect(counts()).toEqual(shown({ history: true, variables: true }))
    expect(
      screen.getAllByText("Some lists are cut off, so Pulse shows only part of them."),
    ).toHaveLength(1)
  })
})
