// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react"
import { useRef } from "react"
import type * as Bpmn from "@miragon/pulse-ui/bpmn"
import type { UseBpmnViewerResult } from "@miragon/pulse-ui/bpmn"
import { afterEach, describe, expect, it, vi } from "vitest"
import { namesCause } from "@miragon/pulse-blocks"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { IncidentCardData, InstanceScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ownPlaceAt } from "../src/router/own-addresses.js"
import {
  BPMN_XML_FEED,
  INCIDENT_TEXT_FEED,
  INSTANCE_SCREEN_FEED,
  type IncidentCause,
} from "../src/screens/instance/instance-feed.js"
import { InstanceScreen } from "../src/screens/instance/instance-screen.js"

/**
 * The instance screen's All with this cause (#671 S8, the design's 2.2): the incident in focus leads
 * to the incident screen's cause narrowed to the engine, at the incident's element as the contract
 * names it, its type, its message's signature and the process and tenant that hold it, the root
 * incident's (the kit world's called instance of pulse-label, in a tenant here and without one),
 * so the cause shows in its process, as a cause row of the screen opens it. A Camunda 7
 * multi-instance body's incident, whose cause the server keys on the body's own id, names the
 * activity it repeats, so the page never learns the body's suffix; a cluster's cause names its own
 * type. The address reads back as the screen's cause mode at that engine.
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

const LABEL = WORLD_SCREENS.calledInstance
const [CARD] = LABEL.incidents as [IncidentCardData]

/** The cause the server keys the card's incident on, as the instance feed answers it. */
const CAUSE: IncidentCause = {
  incidentId: CARD.rootIncident.id,
  activityId: CARD.elementId,
  incidentType: CARD.type,
  signature: "cannot resolve identifier",
}

/** The called instance with its one card changed as a case gives it. */
const labelWith = (card: Partial<IncidentCardData>): InstanceScreenData => ({
  ...LABEL,
  incidents: [{ ...CARD, ...card }],
})

/** The screen of the called instance with its incident in focus, the feed's cause beside it. */
function renderFocused(data: InstanceScreenData = LABEL, cause: IncidentCause = CAUSE) {
  render(
    <TestViewHost
      tools={{
        [INSTANCE_SCREEN_FEED]: { ...data, webApp: null, causes: [cause] },
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-label:1", bpmnXml: null },
        [INCIDENT_TEXT_FEED]: refusal("[unreachable] engine prod-a is down"),
      }}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <InstanceScreen
        engine="prod-a"
        instance={LABEL.instance.id}
        incident={CARD.rootIncident.id}
        navigate={() => {}}
        onTab={() => {}}
      />
    </TestViewHost>,
  )
}

/** A refusal of the server as a feed's result says it. */
function refusal(text: string) {
  return { isError: true, content: [{ type: "text", text }] }
}

/** The address All with this cause leads to, once the card in focus shows. */
async function causeHref(): Promise<string> {
  const card = await screen.findByRole("article")
  const link = await within(card).findByRole("link", { name: "All with this cause" })
  return link.getAttribute("href") ?? ""
}

describe("the instance screen's way to every incident with its cause", () => {
  it("names the process that holds the incident, so the cause shows in it", async () => {
    renderFocused()
    expect(await causeHref()).toBe(
      "/app/engines/prod-a/incidents?process=pulse-label&element=Activity_RenderLabel&type=failedTask&signature=cannot+resolve+identifier",
    )
  })

  it("names the process's tenant where it has one", async () => {
    const definition = { ...CARD.rootIncident.definition, tenantId: "north" }
    renderFocused(labelWith({ rootIncident: { ...CARD.rootIncident, definition } }))
    expect(await causeHref()).toBe(
      "/app/engines/prod-a/incidents?process=pulse-label&tenant=north&element=Activity_RenderLabel&type=failedTask&signature=cannot+resolve+identifier",
    )
  })

  it("names a Camunda 7 multi-instance body's incident at the activity it repeats", async () => {
    renderFocused(LABEL, { ...CAUSE, activityId: `${CARD.elementId}#multiInstanceBody` })
    const href = await causeHref()
    expect(new URL(href, "https://pulse.example").searchParams.get("element")).toBe(
      "Activity_RenderLabel",
    )
    expect(href).not.toContain("multiInstanceBody")
  })

  it("names a cluster's cause by its own type", async () => {
    renderFocused(labelWith({ type: "JOB_NO_RETRIES" }), {
      ...CAUSE,
      incidentType: "JOB_NO_RETRIES",
    })
    expect(await causeHref()).toBe(
      "/app/engines/prod-a/incidents?process=pulse-label&element=Activity_RenderLabel&type=JOB_NO_RETRIES&signature=cannot+resolve+identifier",
    )
  })

  it("leads to the incident screen's cause mode at the engine, in the process and its tenant", async () => {
    const definition = { ...CARD.rootIncident.definition, tenantId: "north" }
    renderFocused(labelWith({ rootIncident: { ...CARD.rootIncident, definition } }))
    const url = new URL(await causeHref(), "https://pulse.example")
    const shown = ownPlaceAt({ pathname: url.pathname, search: url.search })
    expect(shown?.screen).toEqual({
      kind: "incidents",
      engine: "prod-a",
      filter: {
        bpmnProcessId: "pulse-label",
        tenantId: "north",
        elementId: "Activity_RenderLabel",
        type: "failedTask",
        signature: "cannot resolve identifier",
      },
    })
    expect(shown?.place).toEqual({ view: "incidents", engine: "prod-a" })
    expect(shown?.screen.kind === "incidents" && namesCause(shown.screen.filter)).toBe(true)
  })
})
