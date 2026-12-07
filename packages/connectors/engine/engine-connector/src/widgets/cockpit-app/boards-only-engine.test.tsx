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
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_JOB_BACKLOG_DATA,
  ENGINE_LIST_ENGINES,
} from "../../tool-names.js"
import type { CockpitAppData, CockpitEngineInfo, CockpitView } from "../../view-models.js"
import { BOARD } from "../board/board.test-support.js"
import { CockpitApp } from "./app.js"
import { healthOf } from "./app.test-support.js"

afterEach(cleanup)

/**
 * A Camunda 8 cluster in the chat's cockpit (#767, slices C2 to C5 and C7, #841 J4): its overview,
 * its incidents, a cause, its process, its instance list, an instance, its history and its jobs
 * read it, every other route of it (an incident's view, which it opens at its instance instead, so
 * only a start no server sends reaches it here) is ONE state that reads nothing and says what does
 * (the head's sections that read it, the boards that name it, its web app). The start data and the engine list
 * name its dialect, its web app and the boards that name it. Its landing row reads its overview's
 * health, and the cross-engine view, which reads every engine's jobs, leaves it out and names it.
 */

const C7 = { id: "prod-a", environment: "default", dialect: "c7" } as const
const ON_BOARDS: CockpitEngineInfo = {
  id: "orders-c8",
  environment: "default",
  dialect: "c8",
  webAppUrl: "https://operate.example/operate",
  boards: ["invoices"],
}
const ON_NO_BOARD: CockpitEngineInfo = { id: "orders-c8", environment: "default", dialect: "c8" }

/** The route the state shows on: the cluster's incident view, which no route of it reads. */
const UNREAD: CockpitView = { section: "incident-detail", incidentId: "i-1" }

interface Board {
  id: string
  title: string
  engines: string[]
}

/** The server's one board: it names prod-a and every engine whose start data says it does. */
const invoicesOver = (engines: readonly CockpitEngineInfo[]): Board => ({
  id: "invoices",
  title: "Invoices",
  engines: [
    "prod-a",
    ...engines.filter(({ boards }) => boards?.includes("invoices")).map(({ id }) => id),
  ],
})

/** An engine as engine_list_engines names it: its dialect, and its web app as written. */
const listedOf = ({ id, environment, dialect, webAppUrl }: CockpitEngineInfo) => ({
  id,
  environment,
  ...(dialect === undefined ? {} : { dialect }),
  ...(webAppUrl === undefined ? {} : { cockpitUrl: webAppUrl }),
})

/** Stable: the test host memoizes on it. Fullscreen shows the head and the trail apart. */
const FULLSCREEN = { displayMode: "fullscreen" } as const

const overviewOf = (args: Record<string, unknown>) => ({
  summary: { totalDefinitions: 1, totalRunningInstances: 3, totalFailedJobs: 0, totalIncidents: 0 },
  definitions: [],
  engineId: args.engine,
})

/**
 * The cockpit over `engines` as `engine_open_cockpit` hands them over (`started`: the start data
 * names only those), opened on `view` of `engineId`, its engine list naming each with its dialect
 * and web app, as the server's does.
 */
function renderCockpit({
  engines,
  started = engines,
  engineId = null,
  view = null,
  boards = [invoicesOver(engines)],
  locale,
  location,
}: {
  engines: CockpitEngineInfo[]
  started?: CockpitEngineInfo[]
  engineId?: string | null
  view?: CockpitView | null
  boards?: Board[]
  locale?: string
  /** A page's address, whose `claims` names the places its screens show. */
  location?: ViewLocation
}) {
  const actions: HostAction[] = []
  const contexts: string[] = []
  const start = view === null ? null : ({ view, data: null } as unknown as CockpitAppData["start"])
  const data: CockpitAppData = { engineId, engines: started, start }
  render(
    <TestViewHost
      client={createTestQueryClient()}
      host={FULLSCREEN}
      locale={locale}
      {...(location === undefined ? {} : { location, startPage: "/app" })}
      onHostAction={(action) => actions.push(action)}
      onModelContext={(text) => contexts.push(text)}
      tools={{
        [ENGINE_LIST_ENGINES]: () => ({
          engines: engines.map(listedOf),
          environments: [],
          defaultEngineId: null,
          ...(boards.length > 0 ? { boards } : {}),
        }),
        [ENGINE_COCKPIT_OVERVIEW_DATA]: overviewOf,
        [ENGINE_HEALTH_DATA]: healthOf,
        [ENGINE_JOB_BACKLOG_DATA]: (args: Record<string, unknown>) => ({
          executableJobs: 0,
          suspendedJobs: 0,
          jobsDueLater: 0,
          externalTasks: 0,
          engineId: args.engine,
        }),
        [ENGINE_BOARD_DATA]: () => BOARD,
      }}
    >
      <CockpitApp data={data} />
    </TestViewHost>,
  )
  /** Every tool call that named the engine. */
  const readsOf = (engine: string) =>
    actions.flatMap((a) => (a.type === "callTool" && a.args.engine === engine ? [a] : []))
  return { actions, contexts, readsOf }
}

const gate = () => document.querySelector<HTMLElement>("[data-slot='boards-only-engine']")
const landingRow = (name: RegExp) => screen.findByRole("button", { name })

describe("a route that does not read a Camunda 8 cluster: its one state", () => {
  it("names the sections and the boards that show it, each a way in, its web app, reading nothing", async () => {
    const { contexts, readsOf } = renderCockpit({
      engines: [C7, ON_BOARDS],
      engineId: "orders-c8",
      view: UNREAD,
    })
    // The route's one heading at the top, as a route's view bar's title is.
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "orders-c8 is a Camunda 8 engine",
    ])
    expect(
      screen.getByText(
        "This view reads Camunda 7 engines only. Open Overview, Incidents, or Jobs instead, or a board that names it.",
      ),
    ).toBeTruthy()
    const boards = screen.getByRole("list", { name: "Boards that name orders-c8" })
    expect(
      await within(boards).findByRole("button", { name: /^Invoices\s*,\s*2 engines/ }),
    ).toBeTruthy()
    expect(screen.getByText("You can also open it in Operate.")).toBeTruthy()
    const operate = screen.getByRole("link", { name: /^Open in Operate/ })
    expect(operate.getAttribute("href")).toBe("https://operate.example/operate")
    // The route that does not read it reads nothing of it.
    expect(readsOf("orders-c8")).toEqual([])
    // The views that read it (its marks'), and no refusal of the JSON the chat still reads.
    await waitFor(() =>
      expect(contexts.at(-1)).toContain(
        'cockpitViews=["overview","incidents","cluster-detail","process-detail","process-instances","instance-detail","incident-detail","jobs","history","board","landing"]',
      ),
    )
    expect(contexts.at(-1)).toContain('dialect="c8"')
    expect(contexts.at(-1)).toContain('boards=["invoices"]')
    expect(contexts.at(-1)).not.toMatch(/engine_\w+|Offer no analysis/)
    // Its sections are the head's: Overview reads it.
    fireEvent.click(screen.getByRole("button", { name: "Overview" }))
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    await waitFor(() => expect(readsOf("orders-c8")).not.toEqual([]))
  })

  it("leads to a board that names it", async () => {
    renderCockpit({ engines: [C7, ON_BOARDS], engineId: "orders-c8", view: UNREAD })
    const boards = screen.getByRole("list", { name: "Boards that name orders-c8" })
    fireEvent.click(await within(boards).findByRole("button", { name: /^Invoices\b/ }))
    expect(await screen.findByRole("heading", { level: 1, name: "Invoices" })).toBeTruthy()
  })

  it("no board names it, no web app: it names the sections alone", async () => {
    const { contexts } = renderCockpit({
      engines: [C7, ON_NO_BOARD],
      engineId: "orders-c8",
      view: UNREAD,
    })
    expect(gate()).toBeTruthy()
    expect(
      screen.getByText(
        "This view reads Camunda 7 engines only. Open Overview, Incidents, or Jobs instead.",
      ),
    ).toBeTruthy()
    expect(screen.queryByRole("list", { name: /^Boards that name/ })).toBeNull()
    expect(screen.queryByRole("link", { name: /Operate/ })).toBeNull()
    await waitFor(() => expect(contexts.at(-1)).toContain("boardCount=0"))
  })

  it.each([
    [
      ON_BOARDS,
      "Diese Ansicht liest nur Camunda-7-Engines. Öffne stattdessen Übersicht, Incidents oder Jobs, oder ein Board, das sie nennt.",
    ],
    [
      ON_NO_BOARD,
      "Diese Ansicht liest nur Camunda-7-Engines. Öffne stattdessen Übersicht, Incidents oder Jobs.",
    ],
  ])("speaks German on a German host: %#", (engine, description) => {
    renderCockpit({ engines: [C7, engine], engineId: "orders-c8", view: UNREAD, locale: "de" })
    expect(
      screen.getByRole("heading", { level: 1, name: "orders-c8 läuft auf Camunda 8" }),
    ).toBeTruthy()
    expect(screen.getByText(description)).toBeTruthy()
    if (engine.webAppUrl) {
      expect(screen.getByText("Du kannst sie auch in Operate öffnen.")).toBeTruthy()
      expect(screen.getByRole("link", { name: /^In Operate öffnen/ })).toBeTruthy()
      expect(screen.getByRole("list", { name: "Boards, die orders-c8 nennen" })).toBeTruthy()
    }
  })

  it("its overview tells the model it reads a read-only cluster, with no plan that changes it", async () => {
    const { contexts } = renderCockpit({ engines: [C7, ON_BOARDS], engineId: "orders-c8" })
    await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" })
    await waitFor(() => expect(contexts.some((text) => text.includes("readOnly=true"))).toBe(true))
    const cockpit = contexts.filter((text) => text.includes("readOnly=true")).at(-1) ?? ""
    expect(cockpit).toContain('dialect="c8"')
    expect(cockpit).toContain("Pulse reads and never changes")
    expect(cockpit).not.toMatch(/modification|migration plan/)
  })
})

describe("a Camunda 8 cluster on the landing", () => {
  it("its row reads its overview's health and shows its verdict", async () => {
    const { readsOf } = renderCockpit({ engines: [C7, ON_BOARDS] })
    const row = await landingRow(/^orders-c8\s*,/)
    await waitFor(() => expect(row.querySelector("[data-part='verdict']")).not.toBeNull())
    expect(row.dataset.status).not.toBe("boardsOnly")
    expect(
      readsOf("orders-c8")
        .map(({ name }) => name)
        .sort(),
    ).toEqual([ENGINE_COCKPIT_OVERVIEW_DATA, ENGINE_HEALTH_DATA])
  })

  it("the model hears it among the engines some other view does not read, with the views that do", async () => {
    const { contexts } = renderCockpit({ engines: [C7, ON_BOARDS] })
    await waitFor(() => expect(contexts.at(-1)).toContain('camunda8Engines=["orders-c8"]'))
    expect(contexts.at(-1)).toContain(
      'camunda8Views=["overview","incidents","cluster-detail","process-detail","process-instances","instance-detail","incident-detail","jobs","history","board","landing"]',
    )
  })
})

describe("a Camunda 8 cluster in the cross-engine view", () => {
  it("is left out of its reads and sums, and named in one line", async () => {
    const second = { ...C7, id: "prod-b" }
    const billing = { ...ON_NO_BOARD, id: "billing-c8" }
    const { readsOf, contexts } = renderCockpit({ engines: [C7, second, ON_BOARDS, billing] })
    fireEvent.click(await screen.findByRole("button", { name: "Cross-engine overview" }))
    expect(screen.getByText("2 engines · prod-a, prod-b")).toBeTruthy()
    const line = document.querySelector<HTMLElement>("[data-slot='fleet-boards-only']")
    expect(line?.textContent).toBe(
      "Camunda 8, in its own overview but not in this one: orders-c8, billing-c8",
    )
    // Each id is a whole of its own, so the line wraps between ids, never at an id's hyphen.
    const ids = [...line!.querySelectorAll("[data-part='engine-id']")]
    expect(ids.map((id) => id.textContent)).toEqual(["orders-c8,", "billing-c8"])
    await waitFor(() => expect(readsOf("prod-b").length).toBeGreaterThan(0))
    expect(readsOf("billing-c8").filter(({ name }) => name === ENGINE_JOB_BACKLOG_DATA)).toEqual([])
    expect(readsOf("orders-c8").filter(({ name }) => name === ENGINE_JOB_BACKLOG_DATA)).toEqual([])
    await waitFor(() => expect(contexts.at(-1)).toContain('engine=["prod-a","prod-b"]'))
  })

  it("names them in German on a German host", async () => {
    renderCockpit({ engines: [C7, { ...C7, id: "prod-b" }, ON_BOARDS], locale: "de" })
    fireEvent.click(await screen.findByRole("button", { name: "Engine-übergreifende Übersicht" }))
    expect(document.querySelector("[data-slot='fleet-boards-only']")?.textContent).toBe(
      "Camunda 8, in der eigenen Übersicht, nicht in dieser: orders-c8",
    )
  })

  it("is not offered beside one engine it would read alone", async () => {
    renderCockpit({ engines: [C7, ON_BOARDS] })
    await screen.findByRole("region", { name: "Engines" })
    expect(screen.queryByRole("button", { name: "Cross-engine overview" })).toBeNull()
  })
})
