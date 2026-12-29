import { afterEach, describe, expect, test, vi } from "vitest"
import type {
  BoundPanel,
  PanelContext,
  PanelEffects,
  PanelEnd,
} from "@miragon/pulse-runtime-view/core"
import type { PanelState } from "@miragon/pulse-runtime-view/protocol"
import { type Connection, EngineBulkRuns, LiveContexts } from "@miragon/pulse-runtime-view/host-kit"
import { LOCAL_TARGET } from "./local-target.js"
import { CockpitView } from "../src/worker/cockpit-view.js"
import { FakeOrca } from "./fake-orca.js"

afterEach(() => {
  vi.useRealTimers()
})

class StubPanel implements BoundPanel {
  resumed = 0
  ended: PanelEnd | undefined
  answer: () => Promise<void> = () => Promise.resolve()

  constructor(
    readonly context: PanelContext,
    private readonly next: (context: PanelContext) => StubPanel,
  ) {}

  handle(): Promise<void> {
    return this.answer()
  }

  resumeKept(): Promise<void> {
    this.resumed += 1
    return this.answer()
  }

  attend(): void {
    return undefined
  }

  nudge(): void {
    return undefined
  }

  dispose(end?: PanelEnd): void {
    this.ended = end
  }

  rebound(context: PanelContext): StubPanel {
    return this.next(context)
  }
}

class Harness {
  readonly orca = new FakeOrca()
  readonly panels: StubPanel[] = []
  back: { label: string } | undefined
  readonly view: CockpitView

  constructor() {
    this.view = new CockpitView(
      this.orca.api(),
      Harness.connection("shop"),
      (context) => this.stub(context),
      {
        live: new LiveContexts(() => undefined),
        bulkRuns: new EngineBulkRuns(),
        sources: undefined,
        effectsFor: () => ({}) as PanelEffects,
        backOf: () => this.back,
        attention: () => "watched",
      },
    )
  }

  get panel(): StubPanel {
    return this.panels.at(-1)!
  }

  stub(context: PanelContext): StubPanel {
    const panel = new StubPanel(context, (next) => this.stub(next))
    this.panels.push(panel)
    return panel
  }

  static connection(name: string): Connection {
    return {
      target: { ...LOCAL_TARGET, name },
      badge: { name, environment: "local", host: "localhost:8080" },
      lane: { isBlocked: false },
    } as unknown as Connection
  }
}

describe("a cockpit view", () => {
  test("posts its state to every attached frame with the link back", () => {
    const harness = new Harness()
    harness.view.attach("left")
    harness.view.attach("right")
    harness.back = { label: "shop · Processes" }

    harness.panel.context.publish({ status: "loading" } as PanelState)

    expect(harness.orca.posted.map((post) => post.panel)).toEqual(["left", "right"])
    expect(harness.orca.posted[0]?.payload).toMatchObject({ message: { back: harness.back } })
    expect(harness.view.label).toBe("shop")
  })

  test("is called after what it last showed, also while it shows nothing", () => {
    const harness = new Harness()
    const { publish } = harness.panel.context

    publish({
      status: "ready",
      view: { kind: "engine", engine: { name: "shop" } },
    } as unknown as PanelState)
    publish({ status: "loading" } as PanelState)

    expect(harness.view.label).toBe("shop · Processes")
  })

  test("logs an intent that fails", async () => {
    const harness = new Harness()
    harness.panel.answer = () => Promise.reject(new Error("engine down"))

    expect(await harness.view.intent("frame", { type: "refresh" })).toEqual([])
    expect(harness.orca.logs).toEqual(["intent refresh failed: Error: engine down"])
  })

  test("collects frame actions only within the click", async () => {
    vi.useFakeTimers()
    const harness = new Harness()
    harness.panel.answer = () => new Promise(() => undefined)

    const answering = harness.view.intent("frame", { type: "openWebUi" })
    harness.view.frameAction({ kind: "openExternal", url: "https://cockpit/" })
    await vi.advanceTimersByTimeAsync(3000)
    harness.view.frameAction({ kind: "copy", text: "id", label: "Id" })

    expect(await answering).toEqual([{ kind: "openExternal", url: "https://cockpit/" }])
    expect(harness.orca.logs).toEqual(["copy needs a click in the view; it came too late"])
  })

  test("reads again on a new connection only while a frame shows it", () => {
    const harness = new Harness()

    harness.view.hosted.rebind(Harness.connection("shop"))
    expect(harness.panel.resumed).toBe(0)
    harness.view.attach("frame")
    harness.view.hosted.rebind(Harness.connection("shop"))

    expect(harness.panel.resumed).toBe(1)
  })

  test("is empty once its last frame left and disposes its panel", () => {
    const harness = new Harness()
    harness.view.attach("frame")
    harness.view.detach("frame")

    harness.view.dispose()

    expect(harness.view.isEmpty).toBe(true)
    expect(harness.panel.ended).toBe("closed")
  })
})
