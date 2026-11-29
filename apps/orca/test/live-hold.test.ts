import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ViewsFixture } from "./views-fixture.js"

const INSTANCE = JSON.stringify({
  pulse: 1,
  engine: "local",
  view: "instance",
  instanceId: "fake-ORD-1001",
})

const NO_LOCAL_FILES = {
  models: {
    modelOf: () => Promise.resolve(undefined),
    elementIn: () => Promise.resolve(undefined),
  },
  code: { locate: () => Promise.resolve(undefined) },
}

interface Posted {
  readonly message: { readonly state: { readonly status: string; readonly live?: unknown } }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function lastState(fixture: ViewsFixture, frame = "frame"): Posted["message"]["state"] | undefined {
  return (fixture.statesFor(frame) as Posted[]).at(-1)?.message.state
}

async function shown(fixture: ViewsFixture, frame: string): Promise<AbortController> {
  const watching = new AbortController()
  await fixture.views.attach(frame, INSTANCE)
  await fixture.views.intent(frame, { type: "ready" })
  void fixture.views.surfaces.watch(frame, true, watching.signal)
  return watching
}

async function heldInLeftFrame(): Promise<{ fixture: ViewsFixture; left: AbortController }> {
  const fixture = new ViewsFixture(NO_LOCAL_FILES)
  const left = await shown(fixture, "left")
  await fixture.views.intent("left", { type: "holdLiveUpdates", held: true })
  await shown(fixture, "right")
  return { fixture, left }
}

describe("a tab with an open variable editor or move panel", () => {
  test("keeps live updates paused for it while the tab is hidden and shown again", async () => {
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    const signal = new AbortController().signal
    await fixture.views.attach("frame", INSTANCE)
    await fixture.views.intent("frame", { type: "ready" })
    void fixture.views.surfaces.watch("frame", true, signal)
    await fixture.views.intent("frame", { type: "holdLiveUpdates", held: true })

    void fixture.views.surfaces.watch("frame", false, signal)
    void fixture.views.surfaces.watch("frame", true, signal)
    await vi.advanceTimersByTimeAsync(30_000)

    expect(lastState(fixture)).toMatchObject({
      status: "ready",
      live: { status: "paused", reason: "editing" },
    })
    fixture.views.dispose()
  })

  test("keeps it for the editor of one frame while a second frame of the view starts its page", async () => {
    const { fixture } = await heldInLeftFrame()

    await vi.advanceTimersByTimeAsync(30_000)

    expect(lastState(fixture, "left")).toMatchObject({
      status: "ready",
      live: { status: "paused", reason: "editing" },
    })
    fixture.views.dispose()
  })

  test("ends it when the frame that held it starts its page anew", async () => {
    const { fixture } = await heldInLeftFrame()

    await fixture.views.intent("left", { type: "ready" })
    await vi.advanceTimersByTimeAsync(30_000)

    expect(lastState(fixture, "right")).toMatchObject({ live: { status: "live" } })
    fixture.views.dispose()
  })

  test("ends it when the frame that held it closes", async () => {
    const { fixture, left } = await heldInLeftFrame()

    left.abort()
    await vi.advanceTimersByTimeAsync(30_000)

    expect(fixture.closed).toEqual(["left"])
    expect(lastState(fixture, "right")).toMatchObject({ live: { status: "live" } })
    fixture.views.dispose()
  })
})
