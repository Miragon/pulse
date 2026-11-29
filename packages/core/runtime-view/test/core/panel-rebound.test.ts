import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionPanel } from "../../src/core/panels/definition-panel.js"
import { EnginePanel } from "../../src/core/panels/engine-panel.js"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { MigrationPanel } from "../../src/core/panels/migration-panel.js"
import type { Panel, Rebinding } from "../../src/core/panels/panel.js"
import type { LiveUpdates, PanelState, PanelView } from "../../src/core/protocol/index.js"
import { panelFixture, type PanelFixture } from "./support/panel-fixture.js"
import { CHARGE, REVIEW, openPlan, planText, same } from "./support/plan-fixture.js"

const ORDER = BpmnProcessId("pulse-order")

function viewOf(state: PanelState | undefined): PanelView {
  if (state?.status !== "ready") {
    throw new Error(`expected a ready view, got ${state?.status ?? "nothing"}`)
  }
  return state.view
}

async function reboundOnce<Session extends Panel & Rebinding<Session>>(
  panel: Session,
): Promise<{ readonly next: Session; readonly fixture: PanelFixture }> {
  const fixture = panelFixture((runtime) => runtime, { writable: true })
  const next = panel.rebound(fixture.context)
  panel.dispose("rebound")
  await next.handle({ type: "ready" })
  return { next, fixture }
}

function liveOf(state: PanelState): LiveUpdates | undefined {
  return state.status === "loading" ? undefined : state.live
}

async function watchedInstance(fixture: PanelFixture): Promise<InstancePanel> {
  const panel = new InstancePanel(fixture.context, fixture.world.instanceIds["ORD-1001"])
  await panel.handle({ type: "ready" })
  panel.attend("watched")
  return panel
}

async function resumedOnLive(panel: InstancePanel): Promise<PanelFixture> {
  const fixture = panelFixture((runtime) => runtime, { live: "on" })
  const next = panel.rebound(fixture.context)
  panel.dispose("rebound")
  await next.resumeKept()
  next.attend("watched")
  await fixture.scheduler.advance(30_000)
  next.dispose()
  return fixture
}

function instanceReads(fixture: PanelFixture): number {
  return fixture.calls.filter((call) => call === "getInstanceDetail").length
}

function shownWhileReading(fixture: PanelFixture): PanelState | undefined {
  expect(fixture.states.map((state) => state.status)).not.toContain("loading")
  return fixture.states[0]
}

describe("a panel rebound to the connection a reload built", () => {
  test("keeps the definition's version, filter and selection and reads them on the new connection", async () => {
    const first = panelFixture((runtime) => runtime, { writable: true })
    const panel = new DefinitionPanel(first.context, { bpmnProcessId: ORDER })
    await panel.handle({ type: "ready" })
    await panel.handle({
      type: "selectVersion",
      definitionId: first.world.definitionIds["order@1"],
    })
    await panel.handle({ type: "filterInstances", filter: { scope: "all" } })
    const selected = first.world.instanceIds["ORD-1001"]
    await panel.handle({ type: "toggleInstances", ids: [selected], selected: true })

    const { fixture } = await reboundOnce(panel)

    expect(shownWhileReading(fixture)).toMatchObject({
      status: "ready",
      refreshing: true,
      view: { selectedVersion: 1 },
    })
    expect(viewOf(fixture.lastState())).toMatchObject({
      selectedVersion: 1,
      filter: { scope: "all" },
      selection: { count: 1 },
    })
    expect(fixture.calls).toContain("listVersions")
  })

  test("keeps the engine overview's filter", async () => {
    const first = panelFixture()
    const panel = new EnginePanel(first.context)
    await panel.handle({ type: "ready" })
    await panel.handle({ type: "filterProcesses", filter: { scope: "all", search: "order" } })

    const { fixture } = await reboundOnce(panel)

    expect(shownWhileReading(fixture)).toMatchObject({ status: "ready", refreshing: true })
    expect(viewOf(fixture.lastState())).toMatchObject({
      filter: { scope: "all", search: "order" },
    })
    expect(fixture.calls).toContain("listDefinitions")
  })

  test("shows the instance while it reads it on the new connection", async () => {
    const first = panelFixture()
    const panel = new InstancePanel(first.context, first.world.instanceIds["ORD-1001"])
    await panel.handle({ type: "ready" })

    const { fixture } = await reboundOnce(panel)

    expect(shownWhileReading(fixture)).toMatchObject({ status: "ready", refreshing: true })
    expect(fixture.calls).toContain("getInstanceDetail")
    expect(viewOf(fixture.lastState())).toMatchObject({ kind: "instance" })
  })

  test("reads a carried view whole on a live tick before its page asks, and loads no more of it", async () => {
    const first = panelFixture((runtime) => runtime, { live: "on" })
    const panel = new DefinitionPanel(first.context, { bpmnProcessId: ORDER })
    await panel.handle({ type: "ready" })
    const second = panelFixture((runtime) => runtime, { live: "on" })
    const next = panel.rebound(second.context)
    panel.dispose("rebound")

    await next.handle({ type: "loadMoreInstances" })
    expect(second.calls).toEqual([])
    next.attend("watched")
    await second.scheduler.advance(60_000)

    expect(second.calls).toContain("listVersions")
    expect(viewOf(second.lastState())).toMatchObject({ kind: "definition", selectedVersion: 2 })
    next.dispose()
  })

  test("keeps a migration's target version and its mappings", async () => {
    const first = panelFixture((runtime) => runtime, { writable: true })
    const panel = new MigrationPanel(first.context, {
      bpmnProcessId: ORDER,
      sourceDefinitionId: first.world.definitionIds["order@1"],
      instanceIds: [first.world.instanceIds["ORD-1001"]],
    })
    await panel.handle({ type: "ready" })
    await panel.handle({ type: "unmapElement", sourceElementId: REVIEW })

    const { fixture } = await reboundOnce(panel)

    expect(shownWhileReading(fixture)).toMatchObject({ status: "ready", refreshing: true })
    const view = viewOf(fixture.lastState())
    const mapped = view.kind === "migration" ? view.rows.filter((row) => row.targetElementId) : []
    expect(mapped.map((row) => row.sourceElementId)).toEqual([CHARGE])
    expect(fixture.calls).not.toContain("proposeMigration")
  })

  test("shows a migration plan while it checks it on the newly picked engine", async () => {
    const opened = await openPlan(planText(same(REVIEW, CHARGE)))

    const { fixture } = await reboundOnce(opened.panel)

    expect(shownWhileReading(fixture)).toMatchObject({ status: "ready", refreshing: true })
    expect(viewOf(fixture.lastState())).toMatchObject({ summary: "2 mapped · no problems" })
    expect(fixture.calls).toContain("checkMigration")
  })
})

describe("the live updates of a panel rebound to the connection a reload built", () => {
  test("stay held for an editor the page keeps open, so nothing reads under it", async () => {
    const first = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await watchedInstance(first)
    await panel.handle({ type: "holdLiveUpdates", held: true })

    const fixture = await resumedOnLive(panel)

    expect(instanceReads(fixture)).toBe(1)
    expect(liveOf(fixture.lastState())).toEqual({ status: "paused", reason: "editing" })
  })

  test("stay paused when the person paused them", async () => {
    const first = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await watchedInstance(first)
    await panel.handle({ type: "pauseLiveUpdates" })

    const fixture = await resumedOnLive(panel)

    expect(instanceReads(fixture)).toBe(1)
    expect(liveOf(fixture.lastState())).toEqual({ status: "paused", reason: "user" })
  })

  test("run again once a page that starts anew ends the editor's hold", async () => {
    const first = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await watchedInstance(first)
    await panel.handle({ type: "holdLiveUpdates", held: true })
    const fixture = panelFixture((runtime) => runtime, { live: "on" })
    const next = panel.rebound(fixture.context)
    panel.dispose("rebound")

    await next.handle({ type: "ready" })
    next.attend("watched")
    await fixture.scheduler.advance(30_000)

    expect(instanceReads(fixture)).toBeGreaterThan(1)
    expect(liveOf(fixture.lastState())).toEqual({ status: "live", everySeconds: 5 })
    next.dispose()
  })
})
