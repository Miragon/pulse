// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react"
import { useRef } from "react"
import type * as Bpmn from "@miragon/pulse-ui/bpmn"
import type { UseBpmnViewerResult } from "@miragon/pulse-ui/bpmn"
import { afterEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED, INSTANCE_SCREEN_FEED } from "../src/screens/instance/instance-feed.js"
import { InstanceScreen } from "../src/screens/instance/instance-screen.js"

// #838 (from #696): two failed jobs of one multi-instance activity are two root incidents at one
// element, and the instance screen's cards were named alike ("Failed task at Render label", by the
// element's id here, where no diagram names it), and so were the ways on in them. The screen names
// its cards by its list (`useIncidentCardNames` of the blocks): where two would read alike, each
// adds its incident's short id.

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

const [CALLED] = WORLD_SCREENS.instance.incidents

/** The world's root incident and a second one at its element in the same called instance. */
const TWO: InstanceScreenData = {
  ...WORLD_SCREENS.instance,
  incidents: ["5f0ce78e-0d6a-11ef-9c1a-0242ac120002", "6a7b2c1d-0d6a-11ef-9c1a-0242ac120002"].map(
    (id) => ({ ...CALLED, rootIncident: { ...CALLED.rootIncident, id } }),
  ),
}

async function cardNames(locale: string): Promise<(string | null)[]> {
  render(
    <TestViewHost
      tools={{
        [INSTANCE_SCREEN_FEED]: { ...TWO, causes: [] },
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-dispatch:1", bpmnXml: null },
      }}
      locale={locale}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <InstanceScreen engine="prod-a" instance="fake-DSP-3001" navigate={vi.fn()} onTab={vi.fn()} />
    </TestViewHost>,
  )
  const cards = await screen.findAllByRole("article")
  return cards.map((card) => card.getAttribute("aria-label"))
}

describe("the instance screen's incident cards read apart (#838)", () => {
  it("names two cards at one element by their incident's short id", async () => {
    expect(await cardNames("en")).toEqual([
      "Failed task at Activity_RenderLabel, incident 5f0ce78e…",
      "Failed task at Activity_RenderLabel, incident 6a7b2c1d…",
    ])
  })

  it("in German too", async () => {
    expect(await cardNames("de")).toEqual([
      "Failed task an Activity_RenderLabel, Incident 5f0ce78e…",
      "Failed task an Activity_RenderLabel, Incident 6a7b2c1d…",
    ])
  })
})
