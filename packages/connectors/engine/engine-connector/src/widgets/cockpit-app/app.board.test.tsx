// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import {
  TestViewHost,
  createTestQueryClient,
  type HostAction,
  type ViewLocation,
} from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_BOARD_DATA,
  ENGINE_BPMN_XML_DATA,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_LIST_ENGINES,
  ENGINE_PROCESS_INCIDENTS_DATA,
} from "../../tool-names.js"
import type { CockpitAppData, CockpitView } from "../../view-models.js"
import { BOARD, ENDED_INSTANCE, RUNNING_INSTANCE } from "../board/board.test-support.js"
import { CockpitApp } from "./app.js"
import { fakeAddress, headSection, trailLabels } from "./app.test-support.js"

afterEach(cleanup)

const ENGINES = [
  { id: "prod-a", environment: "default" },
  { id: "prod-b", environment: "default" },
]

const BOARD_VIEW = { section: "board", board: "invoices" } as const satisfies CockpitView

/** The board as the engine list names it (ENGINE_BOARDS_DIR). */
const LISTED_BOARD = { id: "invoices", title: "Invoices", engines: ["prod-a", "down", "nowhere"] }

/** Stable: the test host memoizes on it. Fullscreen shows the head and the trail apart. */
const FULLSCREEN = { displayMode: "fullscreen" } as const

/**
 * The cockpit opened on the board by `engine_open_cockpit`: no engine resolved, the start the
 * board's data. The engines' own feeds have no fakes: a view of an engine reads and fails.
 */
function renderBoardCockpit(engines: CockpitAppData["engines"] = ENGINES, location?: ViewLocation) {
  const actions: HostAction[] = []
  const contexts: string[] = []
  const data: CockpitAppData = { engineId: null, engines, start: { view: BOARD_VIEW, data: BOARD } }
  render(
    <TestViewHost
      client={createTestQueryClient()}
      host={FULLSCREEN}
      {...(location === undefined ? {} : { location, startPage: "/app" })}
      onHostAction={(action) => actions.push(action)}
      onModelContext={(text) => contexts.push(text)}
      tools={{
        [ENGINE_LIST_ENGINES]: () => ({
          engines,
          environments: [],
          defaultEngineId: null,
          boards: [LISTED_BOARD],
        }),
        [ENGINE_BOARD_DATA]: () => BOARD,
        [ENGINE_BPMN_XML_DATA]: (args: Record<string, unknown>) => ({
          processDefinitionId: args.processDefinitionId,
          bpmnXml: null,
        }),
      }}
    >
      <CockpitApp data={data} />
    </TestViewHost>,
  )
  const reads = (feed: string) =>
    actions.flatMap((a) => (a.type === "callTool" && a.name === feed ? [a.args] : []))
  return { reads, contexts }
}

const boardHeading = () => screen.queryByRole("heading", { level: 1, name: "Invoices" })
const activeEngine = () =>
  screen.queryByLabelText<HTMLSelectElement>("Selected engine")?.value ?? null
const trail = () => screen.getByRole("navigation", { name: "Breadcrumb" })

/** A board is an app-level route: it reads the engines it names, no engine of the cockpit is open. */
describe("CockpitApp opens a board", () => {
  it("from its seed, without a feed call, the chooser one crumb away", async () => {
    const { reads, contexts } = renderBoardCockpit()
    expect(boardHeading()).toBeTruthy()
    // The view frame's main holds the cockpit: the board's route renders none of its own.
    expect(screen.queryByRole("main")).toBeNull()
    expect(reads(ENGINE_BOARD_DATA)).toEqual([])
    expect(activeEngine()).toBeNull()
    expect(within(trail()).getByRole("button", { name: "All engines" })).toBeTruthy()
    expect(within(trail()).getByText("Invoices").getAttribute("aria-current")).toBe("page")
    await waitFor(() => expect(contexts.at(-1)).toContain('board="invoices"'))
  })

  it("a tile opens its engine's route, and the trail's first crumb leads back to the board", async () => {
    renderBoardCockpit()
    const instances = screen.getByRole("region", { name: "Instances" })
    // The row itself opens its instance (one row convention): no drill, no column of actions.
    expect(within(instances).queryByRole("columnheader", { name: "Actions" })).toBeNull()
    fireEvent.keyDown(within(instances).getAllByRole("row", { name: /^Instance / })[0], {
      key: "Enter",
    })
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    expect(boardHeading()).toBeNull()
    // N10: the board, then the view; no overview the reader never passed, and no section current.
    expect(trailLabels()).toEqual(["Invoices", "INV-0042"])
    expect(headSection("Overview").getAttribute("aria-current")).toBeNull()
    expect(headSection("Incidents").getAttribute("aria-current")).toBeNull()
    // The drill carries the name the tile gives, as the cockpit's own drills do.
    expect(within(trail()).getByText("INV-0042").getAttribute("aria-current")).toBe("page")
    expect(within(trail()).queryByText(`Instance ${RUNNING_INSTANCE.slice(0, 8)}…`)).toBeNull()
    fireEvent.click(within(trail()).getByRole("button", { name: "Invoices" }))
    expect(boardHeading()).toBeTruthy()
  })

  it("an engine opened from the board keeps the board as its first crumb when it switches section", async () => {
    renderBoardCockpit()
    const engines = screen.getByRole("group", { name: "Engines of this board" })
    fireEvent.click(within(engines).getByRole("button", { name: /prod-a/ }))
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    fireEvent.click(screen.getByRole("button", { name: "Incidents" }))
    expect(within(trail()).getByRole("button", { name: "Invoices" })).toBeTruthy()
  })

  it("with one engine the chooser shows too: it lists the board, which opens again", async () => {
    renderBoardCockpit([{ id: "prod-a", environment: "default" }])
    expect(boardHeading()).toBeTruthy()
    // The chooser shows once the engine list names the board.
    const crumbs = await screen.findByRole("navigation", { name: "Breadcrumb" })
    fireEvent.click(within(crumbs).getByRole("button", { name: "All engines" }))
    const boards = screen.getByRole("region", { name: "Boards" })
    expect(within(screen.getByRole("region", { name: "Engines" })).getByRole("button")).toBeTruthy()
    fireEvent.click(within(boards).getByRole("button", { name: /^Invoices\b/ }))
    expect(boardHeading()).toBeTruthy()
    expect(within(trail()).getByText("Invoices").getAttribute("aria-current")).toBe("page")
  })

  // The cockpit reads a Camunda 8 engine's overview, its incidents (ROUTE_DIALECTS, #767 C2), its
  // process (C4), an instance and its history (C5), so a board offers a way into its process and
  // into an instance: its counts and summary rows open nothing, its process its process view, an
  // instance's row that instance, its chip its overview.
  it("a Camunda 8 engine: its process and an instance open here, its counts nothing, its chip its overview", async () => {
    const c8 = {
      id: "prod-a",
      environment: "default",
      dialect: "c8" as const,
      boards: ["invoices"],
    }
    const { reads } = renderBoardCockpit([c8, { id: "prod-b", environment: "default" }])
    // Every button left: the board's own (Refresh, the trail), a copy, the chip, its process.
    const names = screen.getAllByRole("button").map((button) => button.textContent ?? "")
    expect(names.filter((name) => /^Open/.test(name))).toEqual(["Open process"])
    expect(names).toContain("Refresh")
    // A table whose rows open on a click alone has no column for their actions.
    const instances = screen.getByRole("region", { name: "Instances" })
    expect(within(instances).queryByRole("columnheader", { name: "Actions" })).toBeNull()
    expect(reads(ENGINE_INSTANCE_DETAIL_DATA)).toEqual([])
    expect(reads(ENGINE_HEALTH_DATA)).toEqual([])
    const engines = screen.getByRole("group", { name: "Engines of this board" })
    fireEvent.click(within(engines).getByRole("button", { name: /prod-a/ }))
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    await waitFor(() => expect(reads(ENGINE_COCKPIT_OVERVIEW_DATA)).not.toEqual([]))
    cleanup()
    // Its process opens the cockpit's process of that engine (#767 C4).
    const opened = renderBoardCockpit([c8, { id: "prod-b", environment: "default" }])
    fireEvent.click(screen.getByRole("button", { name: /^Open process/ }))
    await waitFor(() => expect(opened.reads(ENGINE_PROCESS_INCIDENTS_DATA)).not.toEqual([]))
    expect(opened.reads(ENGINE_PROCESS_INCIDENTS_DATA)[0]).toMatchObject({ engine: "prod-a" })
    cleanup()
    // An instance's row opens the cockpit's instance of that engine (#767 C5).
    const row = renderBoardCockpit([c8, { id: "prod-b", environment: "default" }])
    const rows = within(screen.getByRole("region", { name: "Instances" }))
    fireEvent.click(rows.getByRole("row", { name: /^Instance INV-0042/ }))
    await waitFor(() => expect(row.reads(ENGINE_INSTANCE_DETAIL_DATA)).not.toEqual([]))
    expect(row.reads(ENGINE_INSTANCE_DETAIL_DATA)[0]).toMatchObject({
      engine: "prod-a",
      processInstanceId: RUNNING_INSTANCE,
    })
  })

  // The web app's page shows a Camunda 8 engine's processes, a process, an instance and its history
  // on screens of its own, as it claims their places (`ViewLocation.claims`): there the board's
  // tiles and chip open them, the cockpit names the place whole and leaves it to the page, and an
  // incident opens the instance that holds it, since no route reads a Camunda 8 incident by its id.
  it("on a page whose screens show a Camunda 8 engine, its tiles and chip open them there", async () => {
    const c8 = {
      id: "prod-a",
      environment: "default",
      dialect: "c8" as const,
      boards: ["invoices"],
    }
    const SCREENS = new Set(["overview", "process-detail", "instance-detail", "history"])
    const pageShows = (args: Readonly<Record<string, unknown>>) =>
      typeof args.view === "string" && SCREENS.has(args.view)
    const opened = async (open: () => void, place: Record<string, unknown>) => {
      const address = fakeAddress(undefined, pageShows)
      const { reads } = renderBoardCockpit([c8], address.location)
      open()
      await waitFor(() =>
        expect(address.reports.at(-1)).toMatchObject({ place: { args: place }, entry: "push" }),
      )
      // The page takes over: the cockpit renders nothing and reads nothing of the engine.
      expect(boardHeading()).toBeNull()
      expect(reads(ENGINE_INSTANCE_DETAIL_DATA)).toEqual([])
      expect(reads(ENGINE_COCKPIT_OVERVIEW_DATA)).toEqual([])
      cleanup()
    }
    const instances = () => screen.getByRole("region", { name: "Instances" })
    await opened(
      () => fireEvent.click(within(instances()).getByRole("row", { name: /^Instance INV-0042/ })),
      { view: "instance-detail", engine: "prod-a", processInstanceId: RUNNING_INSTANCE },
    )
    await opened(
      () => fireEvent.click(within(instances()).getAllByRole("row", { name: /^Instance / })[1]),
      { view: "history", engine: "prod-a", processInstanceId: ENDED_INSTANCE },
    )
    await opened(
      () =>
        fireEvent.click(
          within(screen.getByRole("region", { name: "Incidents" })).getAllByRole("row")[1],
        ),
      { view: "instance-detail", engine: "prod-a", processInstanceId: RUNNING_INSTANCE },
    )
    await opened(
      () =>
        fireEvent.click(
          within(screen.getByRole("group", { name: "Engines of this board" })).getByRole("button", {
            name: /^prod-a/,
          }),
        ),
      { view: "overview", engine: "prod-a" },
    )
  })

  it("'All engines' leaves the board for the chooser", () => {
    renderBoardCockpit()
    fireEvent.click(screen.getByRole("button", { name: "All engines" }))
    expect(screen.getByRole("heading", { level: 1, name: "Operations Cockpit" })).toBeTruthy()
  })
})
