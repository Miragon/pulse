// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import type { CockpitAppData, ProcessInstancesData } from "../../view-models.js"
import {
  ENGINE_HEALTH_DATA,
  ENGINE_JOB_BACKLOG_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../../tool-names.js"
import { engineInstructions } from "../../instructions.js"
import {
  activeEngine,
  boot,
  ENGINES,
  type EngineList,
  headSection,
  type HostMode,
  INLINE,
  JOBS_DATA,
  onLanding,
  renderCockpitOn,
  trailLabels,
} from "./app.test-support.js"

// One retry-free client per test; the test reads and pokes its cache.
let queryClient = createTestQueryClient()

afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

function renderCockpit(bootstrap?: CockpitAppData, list?: EngineList, displayMode?: HostMode) {
  return renderCockpitOn(queryClient, bootstrap, list, displayMode)
}

/**
 * A case renders widgets in happy-dom and waits for their queries: up to 0.2 s alone, up to 2.6 s
 * on the CI runner, where `pnpm test` runs every package's suite at once on four cores.
 */
const RENDER = { timeout: 15_000 }

/** A profile the server refused: the picker lists it as not answering, and opening it says why. */
describe("CockpitApp lists a refused engine with the others", RENDER, () => {
  const REFUSED = [{ id: "locked", environment: "prod", reason: "auth.tokenEnv is missing." }]

  it("the picker shows it among the engines, its profile refused in words", async () => {
    renderCockpit(boot(null, ENGINES), { engines: ENGINES, refused: REFUSED })
    expect(
      await screen.findByRole("button", { name: /^locked\b.*refused$/ }, { timeout: 5_000 }),
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: /^prod-a\b/ })).toBeTruthy()
  })

  it("keeps the order of the profiles when the engine list answers", async () => {
    // The start data names the profiles in their order, the list names the usable ones first.
    const locked = { id: "locked", environment: "default" }
    const refused = [{ ...locked, reason: "auth.tokenEnv is missing." }]
    renderCockpit(boot(null, [ENGINES[0], locked, ENGINES[1]]), { engines: ENGINES, refused })
    // The list names prod-b the default: once that shows, the list has answered.
    await screen.findByRole("button", { name: /^prod-b\b.*\bdefault\b/ }, { timeout: 5_000 })
    const rows = screen.getAllByRole("button", { name: /^(prod-a|prod-b|locked)\b/ })
    expect(rows.map((row) => row.textContent?.slice(0, 6))).toEqual(["prod-a", "locked", "prod-b"])
  })

  it("opening it shows why it cannot be used, from the server's code", async () => {
    renderCockpit(boot(null, ENGINES), { engines: ENGINES, refused: REFUSED })
    fireEvent.click(await screen.findByRole("button", { name: /^locked\b/ }))
    expect(
      await screen.findByText("Engine locked cannot be used: its profile is refused", undefined, {
        timeout: 5_000,
      }),
    ).toBeTruthy()
  })
})

describe("CockpitApp navigation is side-effect free", RENDER, () => {
  // Navigation never moves the default engine, so the model must learn the viewed engine.
  it("tells the model which engine the operator is viewing, and to pin it", async () => {
    const { modelContexts } = renderCockpit()
    fireEvent.click(await screen.findByRole("button", { name: /prod-a/ }))
    await waitFor(() => expect(modelContexts.at(-1)).toContain('Ids: engine="prod-a"'))
    const instructions = engineInstructions({
      engineIds: ["prod-a", "prod-b"],
      toolset: "operations",
    })
    expect(instructions).toContain(
      "widget model contexts (the view the operator is on) carry an Ids line: while it names a single `engine`, pass it on every engine call",
    )
  })
})

/** #341 K43 / N105: opens where `engine_open_cockpit` resolved, and the context says what is shown. */
describe("CockpitApp opens on the bootstrap's engine", RENDER, () => {
  it("a resolved engine (per-call `engine` or default engine): lands on it, not on the picker", async () => {
    const { modelContexts } = renderCockpit(boot("prod-a", ENGINES))
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    expect(onLanding()).toBe(false)
    await waitFor(() => expect(modelContexts.at(-1)).toContain('Ids: engine="prod-a"'))
    // The view frame's main holds the cockpit: an engine's route renders none of its own.
    expect(screen.queryByRole("main")).toBeNull()
  })

  it("a single engine: lands on it", async () => {
    const solo = [{ id: "solo", environment: "default" }]
    const { modelContexts } = renderCockpit(boot("solo", solo), { engines: solo })
    await waitFor(() => expect(modelContexts.at(-1)).toContain('Ids: engine="solo"'))
    expect(onLanding()).toBe(false)
  })

  it("no resolved engine: the picker, and the model hears it is on the picker", async () => {
    const { modelContexts } = renderCockpit()
    expect(onLanding()).toBe(true)
    await waitFor(() => expect(modelContexts.at(-1)).toContain("engine picker"))
    const last = modelContexts.at(-1)!
    expect(last).not.toMatch(/Ids: engine="/)
    expect(last).toContain('engines=["prod-a","prod-b"]')
  })
})

/** #341 N106 */
describe("CockpitApp reconciles its engine scope with the engine list", RENDER, () => {
  const THREE = [...ENGINES, { id: "prod-c", environment: "default" }]

  async function reloadEngines(list: { engines: CockpitAppData["engines"] }, next: typeof THREE) {
    list.engines = next
    await queryClient.invalidateQueries({ queryKey: ["engine:engines"] })
  }

  it("the open engine leaves the list, two remain: back to the picker, saying why", async () => {
    const list = { engines: THREE }
    const { modelContexts } = renderCockpit(boot("prod-a", THREE), list)
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))

    await reloadEngines(list, THREE.slice(1))

    await waitFor(() => expect(onLanding()).toBe(true))
    expect(screen.getByText(/prod-a is no longer configured on this server/)).toBeTruthy()
    await waitFor(() => expect(modelContexts.at(-1)).toContain("engine picker"))
  })

  it("the open engine leaves the list, one remains: opens on it", async () => {
    const list = { engines: ENGINES }
    const { modelContexts } = renderCockpit(boot("prod-a", ENGINES), list)
    await waitFor(() => expect(modelContexts.at(-1)).toContain('Ids: engine="prod-a"'))

    await reloadEngines(list, [ENGINES[1]])

    await waitFor(() => expect(modelContexts.at(-1)).toContain('Ids: engine="prod-b"'))
    expect(screen.getByText(/prod-a is no longer configured on this server/)).toBeTruthy()
  })

  it("a bootstrap engine the loaded list does not carry falls back the same way", async () => {
    renderCockpit(boot("prod-a", THREE), { engines: THREE.slice(1) })
    await waitFor(() => expect(onLanding()).toBe(true))
    expect(screen.getByText(/prod-a is no longer configured on this server/)).toBeTruthy()
  })
})

/** The cross-engine overview reads the engines themselves: no other module gates it. */
describe("CockpitApp offers the cross-engine overview with two engines or more", RENDER, () => {
  it("from the picker, with nothing but the engine module's feeds", async () => {
    const { reads } = renderCockpit()
    fireEvent.click(await screen.findByRole("button", { name: "Cross-engine overview" }))
    expect(
      await screen.findByRole("heading", { level: 1, name: "Cross-engine overview" }),
    ).toBeTruthy()
    expect(screen.getByRole("region", { name: "Process landscape" })).toBeTruthy()
    await waitFor(() => expect(reads(ENGINE_JOB_BACKLOG_DATA)).toHaveLength(2))
  })

  it("from an engine's head", async () => {
    renderCockpit(boot("prod-a", ENGINES))
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    fireEvent.click(screen.getByRole("button", { name: "Cross-engine overview" }))
    expect(
      await screen.findByRole("heading", { level: 1, name: "Cross-engine overview" }),
    ).toBeTruthy()
  })

  it("not with one engine", async () => {
    const solo = [{ id: "solo", environment: "default" }]
    renderCockpit(boot("solo", solo), { engines: solo })
    expect(await screen.findByRole("heading", { name: "solo · Overview" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Cross-engine overview" })).toBeNull()
  })
})

/** #322 U4, U15, U20, U27 */
describe("CockpitApp head", RENDER, () => {
  const ENVIRONMENTS = [
    { id: "prod-a", environment: "prod" },
    { id: "test-a", environment: "test" },
  ]

  it("names the engine and its environment as a text chip", async () => {
    renderCockpit(boot("prod-a", ENVIRONMENTS), { engines: ENVIRONMENTS })
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    const chip = document.querySelector(
      "[data-slot='engine-context'] [data-slot='environment-chip']",
    )
    expect(chip?.textContent).toBe("Environment prod")
    expect(screen.getByRole("group", { name: "PROD" })).toBeTruthy()
  })

  it("'All engines' leads back to the chooser; the last crumb is the current page", async () => {
    renderCockpit(boot("prod-a", ENVIRONMENTS), { engines: ENVIRONMENTS })
    const trail = await screen.findByRole("navigation", { name: "Breadcrumb" })
    const current = within(trail).getByText("Overview")
    expect(current.getAttribute("aria-current")).toBe("page")
    fireEvent.click(within(trail).getByRole("button", { name: "All engines" }))
    await waitFor(() => expect(onLanding()).toBe(true))
  })

  it("has one refresh control", async () => {
    renderCockpit(boot("prod-a", ENVIRONMENTS), { engines: ENVIRONMENTS })
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    // The head holds the one Refresh (#322 U27); the overview header brings none of its own.
    expect(await screen.findByRole("heading", { name: "prod-a · Overview" })).toBeTruthy()
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  })

  it("no engines at all: the product signature over the app-level empty state", async () => {
    renderCockpit(boot(null, []), { engines: [] })
    expect(
      await screen.findByRole("heading", { level: 2, name: "No engines configured" }),
    ).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1, name: "Operations Cockpit" })).toBeTruthy()
    expect(screen.getByText("Pulse")).toBeTruthy()
    expect(document.querySelectorAll("[data-brand-mark='komet']")).toHaveLength(1)
  })
})

/** The start view `engine_open_cockpit` names: where the cockpit opens, seeded with its data. */
describe("CockpitApp opens on the start view", RENDER, () => {
  it("a head section's start is current in the head, with no picker", async () => {
    renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    await waitFor(() => expect(headSection("Jobs").getAttribute("aria-current")).toBe("page"))
    expect(headSection("Overview").getAttribute("aria-current")).toBeNull()
    expect(onLanding()).toBe(false)
  })

  it("renders the start view from its seed without a feed call", async () => {
    const { reads } = renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    expect(await screen.findByText("No jobs in this selection.")).toBeTruthy()
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
  })

  it("a start below the head sections sits under the overview crumb", async () => {
    renderCockpit(
      boot("prod-a", ENGINES, { section: "process-instances", processDefinitionKey: "invoice" }),
    )
    await waitFor(() => expect(trailLabels()).toEqual(["All engines", "Overview", "Instances"]))
    expect(headSection("Overview").getAttribute("aria-current")).toBe("page")
  })

  it("another view gets no seed: it reads its own feeds", async () => {
    const { reads } = renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    fireEvent.click(await screen.findByRole("button", { name: "Overview" }))
    await waitFor(() => expect(reads(ENGINE_HEALTH_DATA)).toEqual([{ engine: "prod-a" }]))
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
  })

  it("another engine gets no seed: it reads on that engine, in the same section (N7)", async () => {
    const { reads } = renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    await waitFor(() => expect(activeEngine()).toBe("prod-a"))
    fireEvent.change(screen.getByLabelText("Selected engine"), { target: { value: "prod-b" } })
    await waitFor(() =>
      expect(reads(ENGINE_JOBS_DATA)).toEqual([expect.objectContaining({ engine: "prod-b" })]),
    )
    expect(headSection("Jobs").getAttribute("aria-current")).toBe("page")
  })

  it("the Jobs head section resets the stack", async () => {
    renderCockpit(
      boot("prod-a", ENGINES, { section: "process-instances", processDefinitionKey: "invoice" }),
    )
    await waitFor(() => expect(trailLabels()).toContain("Instances"))
    fireEvent.click(headSection("Jobs"))
    await waitFor(() => expect(headSection("Jobs").getAttribute("aria-current")).toBe("page"))
    expect(trailLabels()).toEqual(["All engines", "Jobs"])
  })

  it("a re-delivered bootstrap with another start view lands on that view", async () => {
    const { redeliver } = renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    await waitFor(() => expect(headSection("Jobs").getAttribute("aria-current")).toBe("page"))
    redeliver(boot("prod-a", ENGINES, { section: "incidents" }))
    await waitFor(() => expect(headSection("Incidents").getAttribute("aria-current")).toBe("page"))
    expect(trailLabels()).toEqual(["All engines", "Incidents"])
  })

  // `viewKey` ignores the focus, so the boot key must not.
  it("a re-delivered bootstrap that differs only by the focus opens on that focus", async () => {
    const detail = { section: "process-detail", processDefinitionKey: "invoice" } as const
    const { redeliver } = renderCockpit(boot("prod-a", ENGINES, detail))
    await waitFor(() => expect(trailLabels()).toEqual(["All engines", "Overview", "invoice"]))
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("Overview"),
    )
    await waitFor(() => expect(trailLabels()).toEqual(["All engines", "Overview"]))
    redeliver(boot("prod-a", ENGINES, { ...detail, focus: "incidents" }))
    await waitFor(() => expect(trailLabels()).toEqual(["All engines", "Overview", "invoice"]))
  })

  // The list keeps its conditions as its own state, so another start must begin it anew (#980).
  it("a re-delivered bootstrap with other conditions opens the instance list on those", async () => {
    const by = (value: string) =>
      boot("prod-a", ENGINES, {
        section: "process-instances",
        processDefinitionKey: "invoice",
        variables: [{ name: "route", operator: "equals", value }],
      })
    const instances: ProcessInstancesData = {
      processDefinitionKey: "invoice",
      processDefinitionName: "Invoice",
      namesDefinitionId: null,
      totalCount: 0,
      returnedCount: 0,
      allCount: 0,
      withIncidentCount: 0,
      suspendedCount: null,
      instances: [],
      filters: {},
      fetchedAt: "2026-12-22T10:00:00.000Z",
    }
    const { reads, redeliver } = renderCockpit(by("done"), { engines: ENGINES, instances })
    await waitFor(() => expect(reads(ENGINE_PROCESS_INSTANCES_DATA)).toHaveLength(1))
    redeliver(by("review"))
    await waitFor(() =>
      expect(reads(ENGINE_PROCESS_INSTANCES_DATA).at(-1)).toMatchObject({
        variables: [{ name: "route", operator: "equals", value: "review" }],
      }),
    )
  })

  // The seed is the tool call's snapshot: after the user left the start view, a cache entry
  // TanStack has collected (gcTime) must not come back as fresh data.
  it("a later visit to the start view reads live, never the tool call's snapshot again", async () => {
    const { reads } = renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA))
    expect(await screen.findByText("No jobs in this selection.")).toBeTruthy()
    fireEvent.click(headSection("Overview"))
    await waitFor(() => expect(reads(ENGINE_HEALTH_DATA)).toEqual([{ engine: "prod-a" }]))
    queryClient.removeQueries({ queryKey: ["engine:jobs"] })
    fireEvent.click(headSection("Jobs"))
    await waitFor(() => expect(reads(ENGINE_JOBS_DATA)).toHaveLength(1))
    expect(reads(ENGINE_JOBS_DATA)[0]).toMatchObject({ engine: "prod-a" })
  })
})

/** #396: inline is a card, so the head and the trail share one row. */
describe("CockpitApp inline", RENDER, () => {
  const sections = () => screen.queryByRole("navigation", { name: "Cockpit sections" })
  const trail = () => screen.queryByRole("navigation", { name: "Breadcrumb" })

  it("a drilled view's trail takes the sections' place in the head", async () => {
    const instances = { section: "process-instances", processDefinitionKey: "invoice" } as const
    renderCockpit(boot("prod-a", ENGINES, instances), { engines: ENGINES }, INLINE)
    await waitFor(() => expect(trailLabels()).toEqual(["All engines", "Overview", "Instances"]))
    expect(sections()).toBeNull()
  })

  it("a head section shows its sections and no trail", async () => {
    renderCockpit(boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA), undefined, INLINE)
    await waitFor(() => expect(headSection("Jobs").getAttribute("aria-current")).toBe("page"))
    expect(trail()).toBeNull()
  })

  it("the trail's first crumb leads back to the sections", async () => {
    const detail = { section: "process-detail", processDefinitionKey: "invoice" } as const
    renderCockpit(boot("prod-a", ENGINES, detail), undefined, INLINE)
    fireEvent.click(
      within(await screen.findByRole("navigation", { name: "Breadcrumb" })).getByText("Overview"),
    )
    await waitFor(() => expect(headSection("Overview").getAttribute("aria-current")).toBe("page"))
    expect(trail()).toBeNull()
  })
})
