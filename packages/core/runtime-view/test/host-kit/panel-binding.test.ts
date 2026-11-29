import { describe, expect, test } from "vitest"
import type { Attention, BoundPanel, PanelContext, PanelEnd } from "../../src/core/index.js"
import type { EngineBadge, PanelState, WebviewIntent } from "../../src/core/protocol/index.js"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { PanelBinding } from "../../src/host-kit/index.js"
import { panelFixture } from "../core/support/panel-fixture.js"

const SHOP: EngineBadge = { name: "shop-dev", environment: "local", host: "localhost:8080" }

class StubPanel implements BoundPanel {
  readonly intents: WebviewIntent[] = []
  readonly attended: Attention[] = []
  readonly ends: (PanelEnd | undefined)[] = []
  nudged = 0
  resumed = 0
  next: StubPanel | undefined

  constructor(readonly context?: PanelContext) {}

  get handled(): WebviewIntent["type"][] {
    return this.intents.map((intent) => intent.type)
  }

  handle(intent: WebviewIntent): Promise<void> {
    this.intents.push(intent)
    return Promise.resolve()
  }

  resumeKept(): Promise<void> {
    this.resumed += 1
    return Promise.resolve()
  }

  attend(attention: Attention): void {
    this.attended.push(attention)
  }

  nudge(): void {
    this.nudged += 1
  }

  dispose(end?: PanelEnd): void {
    this.ends.push(end)
  }

  rebound(context: PanelContext): StubPanel {
    this.next = new StubPanel(context)
    return this.next
  }
}

function bound() {
  const states: PanelState[] = []
  const first = new StubPanel()
  const binding = new PanelBinding(first, (state) => states.push(state))
  return { states, first, binding }
}

const CONTEXT = {} as PanelContext

describe("a host's binding of a panel to its connection", () => {
  test("hands a reload's connection to the panel's next session and ends the last as rebound", () => {
    const { first, binding } = bound()

    const next = binding.rebind(CONTEXT)
    binding.dispose()

    expect(next).toBe(first.next)
    expect(next.context).toBe(CONTEXT)
    expect(binding.session).toBe(next)
    expect(first.ends).toEqual(["rebound"])
    expect(next.ends).toEqual(["closed"])
  })

  test("says in the panel that its engine is gone, ends its session once and reads nothing", async () => {
    const { states, first, binding } = bound()

    binding.lose(SHOP)
    binding.lose(SHOP)
    await binding.handle({ type: "openWebUi" })
    await binding.handle({ type: "refresh" })
    binding.attend("watched")
    binding.nudge()
    binding.dispose()

    const gone = {
      status: "failed",
      engine: SHOP,
      problem: {
        title: "Pulse has no engine named shop-dev.",
        detail:
          "Check your project file and your CLI config. This view keeps what you set and reads shop-dev again once Pulse lists it.",
        canEditConnection: false,
      },
    }
    expect(binding.isGone).toBe(true)
    expect(states).toEqual([gone, gone])
    expect(first.handled).toEqual([])
    expect(first.attended).toEqual([])
    expect(first.nudged).toBe(0)
    expect(first.ends).toEqual(["rebound"])
  })

  test("binds a gone panel again once its engine is back, keeping what its last session held", async () => {
    const { first, binding } = bound()
    binding.lose(SHOP)

    const next = binding.rebind(CONTEXT)
    await binding.handle({ type: "ready" })
    binding.attend("watched")
    binding.nudge()

    expect(binding.isGone).toBe(false)
    expect(next).toBe(first.next)
    expect(next.handled).toEqual(["ready"])
    expect(next.attended).toEqual(["watched"])
    expect(next.nudged).toBe(1)
  })

  test("resumes a rebound session for the page it keeps, without the page start that ends a hold", async () => {
    const { first, binding } = bound()

    const next = binding.rebind(CONTEXT)
    await binding.resume()

    expect(next.resumed).toBe(1)
    expect(next.handled).toEqual([])
    expect(first.resumed).toBe(0)
  })

  test("answers a resume with the gone state and hands a closing editor's release to the kept session", async () => {
    const { states, first, binding } = bound()
    binding.lose(SHOP)

    await binding.resume()
    await binding.handle({ type: "holdLiveUpdates", held: false })

    expect(states.map((state) => state.status)).toEqual(["failed", "failed"])
    expect(first.resumed).toBe(0)
    expect(first.handled).toEqual(["holdLiveUpdates"])
  })

  test("answers a page that starts anew with the gone state and ends its editor's hold in the kept session", async () => {
    const { states, first, binding } = bound()
    binding.lose(SHOP)

    await binding.handle({ type: "ready" })

    expect(states.map((state) => state.status)).toEqual(["failed", "failed"])
    expect(first.intents).toEqual([{ type: "holdLiveUpdates", held: false }])
    expect(first.resumed).toBe(0)
  })

  test.each([
    ["an editor that closed", { type: "holdLiveUpdates", held: false }],
    ["an editor whose page started anew", { type: "ready" }],
  ] as const)(
    "binds a gone panel again without the hold of %s while it was gone",
    async (_, ended) => {
      const first = panelFixture((runtime) => runtime, { live: "on" })
      const panel = new InstancePanel(first.context, first.world.instanceIds["ORD-1001"])
      await panel.handle({ type: "ready" })
      await panel.handle({ type: "holdLiveUpdates", held: true })
      const binding = new PanelBinding(panel, () => undefined)
      binding.attend("hidden")
      binding.lose(SHOP)
      await binding.handle(ended)

      const fixture = panelFixture((runtime) => runtime, { live: "on" })
      binding.rebind(fixture.context)
      await binding.resume()
      binding.attend("watched")
      await fixture.scheduler.advance(30_000)

      const last = fixture.lastState()
      expect(fixture.calls.filter((call) => call === "getInstanceDetail").length).toBeGreaterThan(1)
      expect(last.status === "ready" ? last.live : undefined).toEqual({
        status: "live",
        everySeconds: 5,
      })
      binding.dispose()
    },
  )

  test("keeps a pause the person set through a page that starts anew while the engine is gone", async () => {
    const first = panelFixture((runtime) => runtime, { live: "on" })
    const panel = new InstancePanel(first.context, first.world.instanceIds["ORD-1001"])
    await panel.handle({ type: "ready" })
    await panel.handle({ type: "pauseLiveUpdates" })
    const binding = new PanelBinding(panel, () => undefined)
    binding.lose(SHOP)
    await binding.handle({ type: "ready" })

    const fixture = panelFixture((runtime) => runtime, { live: "on" })
    binding.rebind(fixture.context)
    await binding.resume()
    binding.attend("watched")
    await fixture.scheduler.advance(30_000)

    const last = fixture.lastState()
    expect(fixture.calls.filter((call) => call === "getInstanceDetail")).toHaveLength(1)
    expect(last.status === "ready" ? last.live : undefined).toEqual({
      status: "paused",
      reason: "user",
    })
    binding.dispose()
  })
})
