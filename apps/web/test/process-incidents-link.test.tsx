// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost, type HostAction } from "@miragon/pulse-widget-shell/widgets"
import type { EngineScreenData, ProcessScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ENGINE_SCREEN_FEED } from "../src/screens/engine/engine-feed.js"
import { BPMN_XML_FEED } from "../src/screens/instance/instance-feed.js"
import { INSTANCES_FEED, PROCESS_SCREEN_FEED } from "../src/screens/process/process-feed.js"
import { ProcessScreen } from "../src/screens/process/process-screen.js"
import type { ScreenProcess } from "../src/screens/process/screen-process.js"
import { WIDE } from "../src/screens/use-wide.js"
import { reset } from "./bpmn-viewer.test-support.js"

/**
 * The process screen's way to its process's open root incidents (#671 S8, the design's 2.2): the
 * bar's Incidents of this process, after Copy link and before the version in the engine's web app,
 * opens the incident screen narrowed to the engine and the process in its tenant, where the version
 * shown outlines an element for an open root incident (pulse-order's version 1, an undivided row
 * that knows one of its own), reading no count, else where the engine screen counts one at the
 * process over every version (the kit world's pulse-order, whose open incident stands in its
 * version 1 while the screen shows version 2), a cluster's lower bound too. It offers none, and is
 * never a disabled control, where the process holds none (pulse-dispatch, whose instance waits for
 * an incident in the instance it called; an undivided row's incidents together, which the count
 * decides), where that count failed, or where no version holds an instance with incident, which
 * reads no count at all. The Refresh reads the count again; German.
 */

vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./bpmn-viewer.test-support.js")).FakeViewer,
}))

beforeEach(() => {
  reset()
  window.matchMedia = ((query: string) => ({
    matches: query === WIDE,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})

afterEach(cleanup)

const WEB_APP = {
  url: "https://ops.example/cockpit/#/process-definition/pulse-order:2",
  vendor: "CIB seven",
}

/** The engine screen's feed under prod-a's name: the kit world's counts, or what a case gives. */
const engineScreen = (
  processes: EngineScreenData["processes"] = WORLD_SCREENS.engine.processes,
) => ({
  ...WORLD_SCREENS.engine,
  engine: "prod-a",
  processes,
  webApp: null,
})

/** A refusal of the server as a feed's result says it. */
const refusal = (text: string) => ({ isError: true, content: [{ type: "text", text }] })

/** pulse-order in tenant north, as its process feed answers it there. */
const IN_NORTH: ProcessScreenData = { ...WORLD_SCREENS.process, tenantId: "north" }

/** The process screen's count of the world's pulse-order, every instance of it without incident. */
const QUIET: ProcessScreenData = {
  ...WORLD_SCREENS.process,
  versions: WORLD_SCREENS.process.versions.map((version) => ({ ...version, withIncident: 0 })),
  notices: [],
}

/** pulse-order at its version 2 with its charge's counts a cluster left undivided. */
const undivided = (ownIncidentsAtLeast?: number): ProcessScreenData => ({
  ...WORLD_SCREENS.process,
  badges: [
    {
      elementId: "Activity_ChargePayment",
      running: 0,
      incidents: 3,
      incidentsInCalledInstances: null,
      undivided: true,
      ...(ownIncidentsAtLeast === undefined ? {} : { ownIncidentsAtLeast }),
    },
  ],
})

function renderScreen({
  process = { key: "pulse-order" },
  feed = WORLD_SCREENS.process,
  engine = engineScreen(),
  locale = "en",
}: {
  process?: ScreenProcess
  feed?: ProcessScreenData
  engine?: unknown
  locale?: string
} = {}) {
  const actions: HostAction[] = []
  const navigate = vi.fn<(url: string) => void>()
  render(
    <TestViewHost
      tools={{
        [PROCESS_SCREEN_FEED]: { ...feed, webApp: WEB_APP },
        [INSTANCES_FEED]: WORLD_SCREENS.instanceList,
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-order:2", bpmnXml: "<definitions/>" },
        [ENGINE_SCREEN_FEED]: engine,
      }}
      onHostAction={(action) => actions.push(action)}
      locale={locale}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <ProcessScreen
        engine="prod-a"
        process={process}
        filter={{ scope: "running" }}
        navigate={navigate}
        onFilter={() => {}}
        onVersion={() => {}}
      />
    </TestViewHost>,
  )
  const counts = () =>
    actions.filter((action) => action.type === "callTool" && action.name === ENGINE_SCREEN_FEED)
  return { navigate, counts }
}

/** The bar of the screen, once its process read. */
const bar = async () =>
  (
    await screen.findByRole("heading", { level: 1, name: "Order fulfillment" })
  ).closest<HTMLElement>("[data-slot=view-bar]")!

/** The bar's actions, by their accessible names, in their order. */
const actionsOf = (shown: HTMLElement) =>
  Array.from(
    shown.querySelectorAll<HTMLElement>(
      "[data-slot=view-bar-actions] a, [data-slot=view-bar-actions] button",
    ),
    (action) => action.getAttribute("aria-label") ?? action.textContent.trim(),
  )

/** Lets the screen's later reads answer. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

describe("the process screen's way to its open incidents", () => {
  it("opens the process's incidents on its engine, after Copy link and before the engine's web app", async () => {
    const { navigate, counts } = renderScreen()
    const shown = await bar()
    const link = await within(shown).findByRole("link", { name: "Incidents of this process" })
    expect(link.getAttribute("href")).toBe("/app/engines/prod-a/incidents?process=pulse-order")
    expect(actionsOf(shown)).toEqual([
      "Refresh",
      "Copy link",
      "Incidents of this process",
      "Open in CIB seven (opens in a new tab)",
    ])
    expect(counts()).toHaveLength(1)
    expect(counts()[0]).toMatchObject({ args: { engine: "prod-a" } })
    fireEvent.click(link)
    expect(navigate).toHaveBeenCalledWith("/app/engines/prod-a/incidents?process=pulse-order")
  })

  it("offers the way from the version shown's own root incident, reading no count, its Refresh neither", async () => {
    const { counts } = renderScreen({
      feed: WORLD_SCREENS.olderVersion,
      engine: engineScreen([{ ...WORLD_SCREENS.engine.processes[0], incidents: 0 }]),
    })
    const shown = await bar()
    const link = await within(shown).findByRole("link", { name: "Incidents of this process" })
    expect(link.getAttribute("href")).toBe("/app/engines/prod-a/incidents?process=pulse-order")
    fireEvent.click(within(shown).getByRole("button", { name: "Refresh" }))
    await settle()
    expect(counts()).toEqual([])
  })

  it("offers the way from an undivided row that knows an own root incident, reading no count", async () => {
    const { counts } = renderScreen({ feed: undivided(1) })
    expect(
      await within(await bar()).findByRole("link", { name: "Incidents of this process" }),
    ).toBeTruthy()
    await settle()
    expect(counts()).toEqual([])
  })

  it("leaves an undivided row's incidents together to the count, which counts none", async () => {
    const { counts } = renderScreen({
      feed: undivided(),
      engine: engineScreen([{ ...WORLD_SCREENS.engine.processes[0], incidents: 0 }]),
    })
    await bar()
    await waitFor(() => {
      expect(counts()).toHaveLength(1)
    })
    await settle()
    expect(document.querySelector("[data-part=incidents-link]")).toBeNull()
  })

  it("narrows to the process's tenant where it has one", async () => {
    const north = { ...WORLD_SCREENS.engine.processes[0], tenantId: "north", incidents: 2 }
    renderScreen({
      process: { key: "pulse-order", tenantId: "north" },
      feed: IN_NORTH,
      engine: engineScreen([{ ...WORLD_SCREENS.engine.processes[0], incidents: 0 }, north]),
    })
    const link = await within(await bar()).findByRole("link", { name: "Incidents of this process" })
    expect(link.getAttribute("href")).toBe(
      "/app/engines/prod-a/incidents?process=pulse-order&tenant=north",
    )
  })

  it("counts a cluster's lower bound as an open incident", async () => {
    const bounded = { ...WORLD_SCREENS.engine.processes[0], incidents: 10_000 }
    renderScreen({ engine: engineScreen([{ ...bounded, incidentsAtLeast: true }]) })
    expect(
      await within(await bar()).findByRole("link", { name: "Incidents of this process" }),
    ).toBeTruthy()
  })

  it("offers none for a process whose instance waits on a called instance's incident", async () => {
    const { counts } = renderScreen({
      process: { key: "pulse-dispatch" },
      feed: WORLD_SCREENS.callingProcess,
    })
    await screen.findByRole("heading", { level: 1, name: "Dispatch order" })
    await waitFor(() => {
      expect(counts()).toHaveLength(1)
    })
    await settle()
    expect(screen.queryByRole("link", { name: "Incidents of this process" })).toBeNull()
    expect(document.querySelector("[data-part=incidents-link]")).toBeNull()
  })

  it("offers none where the count failed, never a disabled control", async () => {
    const { counts } = renderScreen({ engine: refusal("[unreachable] engine prod-a is down") })
    await bar()
    await waitFor(() => {
      expect(counts()).toHaveLength(1)
    })
    await settle()
    expect(document.querySelector("[data-part=incidents-link]")).toBeNull()
  })

  it("reads no count where no version holds an instance with incident, its Refresh neither, and offers none", async () => {
    const { counts } = renderScreen({ feed: QUIET })
    const shown = await bar()
    await settle()
    fireEvent.click(within(shown).getByRole("button", { name: "Refresh" }))
    await settle()
    expect(counts()).toEqual([])
    expect(document.querySelector("[data-part=incidents-link]")).toBeNull()
  })

  it("reads the count again with the Refresh", async () => {
    const { counts } = renderScreen()
    const shown = await bar()
    await within(shown).findByRole("link", { name: "Incidents of this process" })
    fireEvent.click(within(shown).getByRole("button", { name: "Refresh" }))
    await waitFor(() => {
      expect(counts()).toHaveLength(2)
    })
  })

  it("names the way in German", async () => {
    renderScreen({ locale: "de" })
    const link = await within(await bar()).findByRole("link", {
      name: "Incidents dieses Prozesses",
    })
    expect(link.getAttribute("title")).toBe("Incidents dieses Prozesses")
  })
})
