import { afterEach, describe, expect, test, vi } from "vitest"
import { BpmnProcessId, DefinitionId, InstanceId } from "@miragon/pulse-engine-core"
import { ViewsFixture } from "./views-fixture.js"

const ENGINE_HANDLE = JSON.stringify({ pulse: 1, engine: "local", view: "engine" })
const MIGRATION = { pulse: 1, engine: "local", view: "migration", bpmnProcessId: "order" }

afterEach(() => {
  vi.useRealTimers()
})

async function attached(): Promise<ViewsFixture> {
  const fixture = new ViewsFixture()
  await fixture.views.attach("frame", ENGINE_HANDLE)
  await fixture.views.intent("frame", { type: "ready" })
  return fixture
}

function liveOf(fixture: ViewsFixture): unknown {
  const posted = fixture.statesFor("frame") as { message: { state: { live?: unknown } } }[]
  return posted.at(-1)?.message.state.live
}

function readsOf(fixture: ViewsFixture): number {
  return fixture.listed.mock.calls.length
}

async function readsWithin(fixture: ViewsFixture, milliseconds: number): Promise<number> {
  const before = readsOf(fixture)
  await vi.advanceTimersByTimeAsync(milliseconds)
  return readsOf(fixture) - before
}

describe("the lifecycle of cockpit views", () => {
  test("a migration opens with the target it was started for", async () => {
    const fixture = new ViewsFixture()
    const target = {
      bpmnProcessId: BpmnProcessId("order"),
      sourceDefinitionId: DefinitionId("order:1"),
      instanceIds: [InstanceId("i-1")],
    }

    await fixture.views.openMigration("local", target, "local/local processes.pulse-view")
    const answer = await fixture.views.attach("frame", JSON.stringify(MIGRATION))

    expect(fixture.opened).toEqual([{ engine: "local", view: "migration", bpmnProcessId: "order" }])
    expect(answer).toEqual({ attached: true })
  })

  test("a definition opens at its version with its filter", async () => {
    const fixture = new ViewsFixture()
    const handle = {
      pulse: 1,
      engine: "local",
      view: "definition",
      bpmnProcessId: "pulse-order",
      definitionId: "pulse-order:1",
      filter: { scope: "running" },
    }

    expect(await fixture.views.attach("frame", JSON.stringify(handle))).toEqual({ attached: true })
  })

  test("a migration no longer open asks to start it again", async () => {
    const fixture = new ViewsFixture()

    expect(await fixture.views.attach("frame", JSON.stringify(MIGRATION))).toEqual({
      attached: false,
      problem: "This migration is no longer open. Start it again from the process definition.",
    })
  })

  test("an intent of no known shape changes nothing and activity counts as use", async () => {
    const fixture = await attached()
    const noteActivity = vi.spyOn(fixture.live, "noteActivity")

    expect(await fixture.views.intent("frame", { type: "nonsense" })).toEqual({
      known: true,
      actions: [],
    })
    expect(await fixture.views.intent("frame", { type: "activity" })).toEqual({
      known: true,
      actions: [],
    })
    expect(noteActivity).toHaveBeenCalledOnce()
  })

  test("a process opened from the engine view links back to it", async () => {
    const fixture = await attached()

    await fixture.views.intent("frame", {
      type: "openProcess",
      bpmnProcessId: "pulse-order",
      toSide: false,
    })

    expect(fixture.opened).toEqual([
      { engine: "local", view: "definition", bpmnProcessId: "pulse-order" },
    ])
  })

  test("a view that cannot open is logged", async () => {
    const fixture = await attached()
    fixture.openFails = true

    await fixture.views.intent("frame", {
      type: "openProcess",
      bpmnProcessId: "pulse-order",
      toSide: false,
    })

    await vi.waitFor(() => {
      expect(fixture.orca.logs).toContain("open definition failed: Error: no workspace")
    })
  })

  test("the panel focuses the engine or the process of a tab", async () => {
    const fixture = await attached()
    await fixture.views.open({ engine: "local", view: "definition", bpmnProcessId: "order" })
    await fixture.views.attach(
      "other",
      JSON.stringify({ pulse: 1, engine: "local", view: "definition", bpmnProcessId: "order" }),
    )

    expect(fixture.views.focusOf("frame")).toBe("engine|local")
    expect(fixture.views.focusOf("other")).toBe("definition|local|order")
    expect(fixture.views.focusOf("stranger")).toBeUndefined()
  })

  test("a view whose engine left the project file stays open for its frame", async () => {
    const fixture = await attached()
    fixture.engines.clear()

    fixture.changeEngines()

    expect(await fixture.views.intent("frame", { type: "ready" })).toEqual({
      known: true,
      actions: [],
    })
  })

  test("a view whose engine changed renders on the new connection", async () => {
    const fixture = await attached()
    const before = fixture.statesFor("frame").length
    fixture.engines.set("local", { ...fixture.connection })

    fixture.changeEngines()

    await vi.waitFor(() => {
      expect(fixture.statesFor("frame").length).toBeGreaterThan(before)
    })
  })

  test("a view reads live from its first frame on, before Orca says the tab is visible", async () => {
    vi.useFakeTimers()
    const fixture = await attached()

    await vi.advanceTimersByTimeAsync(31_000)

    expect(liveOf(fixture)).toMatchObject({ status: "live" })
    expect(readsOf(fixture)).toBeGreaterThan(1)
    fixture.views.dispose()
  })

  test("a view of a local engine reads at once after a saved model", async () => {
    vi.useFakeTimers()
    const fixture = await attached()
    const before = readsOf(fixture)

    fixture.views.nudgeLocal()
    await vi.advanceTimersByTimeAsync(2_000)

    expect(readsOf(fixture)).toBeGreaterThan(before)
    fixture.views.dispose()
  })

  test("a hidden tab reads nothing once the visible tab of its view closed", async () => {
    vi.useFakeTimers()
    const fixture = await attached()
    await fixture.views.attach("twin", ENGINE_HANDLE)
    const twin = new AbortController()
    void fixture.views.surfaces.watch("frame", false, new AbortController().signal)
    void fixture.views.surfaces.watch("twin", true, twin.signal)

    twin.abort()
    await vi.advanceTimersByTimeAsync(6_000)

    expect(fixture.closed).toEqual(["twin"])
    expect(await readsWithin(fixture, 5 * 60_000)).toBe(0)
    fixture.changeEngines()
    expect(await readsWithin(fixture, 5 * 60_000)).toBe(0)
    fixture.views.dispose()
  })

  test("a visible tab goes on reading once a hidden tab of its view closed", async () => {
    vi.useFakeTimers()
    const fixture = await attached()
    await fixture.views.attach("twin", ENGINE_HANDLE)
    const twin = new AbortController()
    void fixture.views.surfaces.watch("frame", true, new AbortController().signal)
    void fixture.views.surfaces.watch("twin", false, twin.signal)

    twin.abort()
    await vi.advanceTimersByTimeAsync(6_000)

    expect(await readsWithin(fixture, 60_000)).toBeGreaterThan(1)
    fixture.views.dispose()
  })

  test("a hidden tab reads nothing after its page started anew", async () => {
    vi.useFakeTimers()
    const fixture = await attached()
    void fixture.views.surfaces.watch("frame", false, new AbortController().signal)

    await fixture.views.attach("frame", ENGINE_HANDLE)
    await fixture.views.intent("frame", { type: "ready" })
    void fixture.views.surfaces.watch("frame", false, new AbortController().signal)

    expect(await readsWithin(fixture, 5 * 60_000)).toBe(0)
    fixture.views.dispose()
  })

  test("a visible tab stops reading once the worker is idle and starts again with the person", async () => {
    vi.useFakeTimers()
    const fixture = await attached()
    void fixture.views.surfaces.watch("frame", true, new AbortController().signal)

    await vi.advanceTimersByTimeAsync(16 * 60_000)
    const whileIdle = readsOf(fixture)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(fixture.live.of(true)).toBe("idle")
    expect(readsOf(fixture)).toBe(whileIdle)

    await fixture.views.intent("frame", { type: "activity" })
    await vi.advanceTimersByTimeAsync(60_000)

    expect(readsOf(fixture)).toBeGreaterThan(whileIdle)
    fixture.views.dispose()
  })
})
