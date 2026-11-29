import { afterEach, describe, expect, test, vi } from "vitest"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { DiagramCache } from "@miragon/pulse-runtime-view/core"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import { ConnectionLive } from "./connection-live.js"
import { ViewsFixture } from "./views-fixture.js"

const NO_LOCAL_FILES = {
  models: {
    modelOf: () => Promise.resolve(undefined),
    elementIn: () => Promise.resolve(undefined),
  },
  code: { locate: () => Promise.resolve(undefined) },
}

const INSTANCE = JSON.stringify({
  pulse: 1,
  engine: "local",
  view: "instance",
  instanceId: "fake-ORD-1001",
})

const DEFINITION = JSON.stringify({
  pulse: 1,
  engine: "local",
  view: "definition",
  bpmnProcessId: "pulse-order",
})

interface Posted {
  readonly message: {
    readonly state: {
      readonly status: string
      readonly refreshing?: boolean
      readonly view?: { readonly selectedVersion?: number; readonly filter?: unknown }
      readonly problem?: { readonly title: string }
      readonly live?: unknown
    }
  }
}

function reloaded(fixture: ViewsFixture): Connection {
  const runtime = new FakeEngine(FakeWorld.seed().state)
  return {
    ...fixture.connection,
    runtime,
    diagrams: new DiagramCache(runtime),
    ...ConnectionLive.of(runtime),
  }
}

function statesOf(fixture: ViewsFixture, frame = "frame"): Posted["message"]["state"][] {
  return (fixture.statesFor(frame) as Posted[]).map((posted) => posted.message.state)
}

async function shownInstance(fixture: ViewsFixture, frame: string): Promise<void> {
  await fixture.views.attach(frame, INSTANCE)
  await fixture.views.intent(frame, { type: "ready" })
  void fixture.views.surfaces.watch(frame, true, new AbortController().signal)
}

async function heldWhileGone(frames: readonly string[]): Promise<ViewsFixture> {
  vi.useFakeTimers()
  const fixture = new ViewsFixture(NO_LOCAL_FILES)
  for (const frame of frames) {
    await shownInstance(fixture, frame)
  }
  await fixture.views.intent(frames[0]!, { type: "holdLiveUpdates", held: true })
  fixture.engines.clear()
  fixture.changeEngines()
  return fixture
}

async function narrowed(): Promise<ViewsFixture> {
  const fixture = new ViewsFixture(NO_LOCAL_FILES)
  const { world } = FakeWorld.seed()
  await fixture.views.attach("frame", DEFINITION)
  await fixture.views.intent("frame", { type: "ready" })
  await fixture.views.intent("frame", {
    type: "selectVersion",
    definitionId: world.definitionIds["order@1"],
  })
  await fixture.views.intent("frame", { type: "filterInstances", filter: { scope: "all" } })
  return fixture
}

async function settledOnVersionOne(fixture: ViewsFixture): Promise<void> {
  await vi.waitFor(() => {
    expect(statesOf(fixture).at(-1)).toMatchObject({
      status: "ready",
      refreshing: false,
      view: { selectedVersion: 1, filter: { scope: "all" } },
    })
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe("a cockpit view when the engines reload", () => {
  test("keeps its version and filter and shows its view while it reads on the new connection", async () => {
    const fixture = await narrowed()
    const before = statesOf(fixture).length

    fixture.engines.set("local", reloaded(fixture))
    fixture.changeEngines()
    await settledOnVersionOne(fixture)

    const since = statesOf(fixture).slice(before)
    expect(since.map((state) => state.status)).not.toContain("loading")
    expect(since[0]).toMatchObject({ status: "ready", refreshing: true })
  })

  test("says so in the view when its engine is gone and reads it again once it is back", async () => {
    const fixture = await narrowed()

    fixture.engines.clear()
    fixture.changeEngines()

    expect(statesOf(fixture).at(-1)).toMatchObject({
      status: "failed",
      problem: { title: "Pulse has no engine named local." },
    })
    expect(await fixture.views.intent("frame", { type: "refresh" })).toEqual({
      known: true,
      actions: [],
    })
    fixture.engines.set("local", reloaded(fixture))
    fixture.changeEngines()
    await settledOnVersionOne(fixture)
  })

  test("keeps reading while its tab is visible", async () => {
    vi.useFakeTimers()
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    await shownInstance(fixture, "frame")
    const next = reloaded(fixture)
    const reads = vi.spyOn(next.runtime, "getInstanceDetail")

    fixture.engines.set("local", next)
    fixture.changeEngines()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(reads.mock.calls.length).toBeGreaterThan(5)
    expect(statesOf(fixture).at(-1)).toMatchObject({ status: "ready" })
    fixture.views.dispose()
  })

  test("ends the hold of an editor whose page started anew while its engine was gone", async () => {
    const fixture = await heldWhileGone(["frame"])
    await fixture.views.intent("frame", { type: "ready" })
    const next = reloaded(fixture)
    const reads = vi.spyOn(next.runtime, "getInstanceDetail")

    fixture.engines.set("local", next)
    fixture.changeEngines()
    await vi.advanceTimersByTimeAsync(30_000)

    expect(reads.mock.calls.length).toBeGreaterThan(1)
    expect(statesOf(fixture).at(-1)).toMatchObject({ status: "ready", live: { status: "live" } })
    fixture.views.dispose()
  })

  test("keeps the hold of one frame's editor while a second frame starts its page and the engine is gone", async () => {
    const fixture = await heldWhileGone(["left", "right"])
    await fixture.views.intent("right", { type: "ready" })

    fixture.engines.set("local", reloaded(fixture))
    fixture.changeEngines()
    await vi.advanceTimersByTimeAsync(30_000)

    expect(statesOf(fixture, "left").at(-1)).toMatchObject({
      status: "ready",
      live: { status: "paused", reason: "editing" },
    })
    fixture.views.dispose()
  })
})
