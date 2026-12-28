import { describe, expect, test } from "vitest"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { panelFixture, type PanelFixture } from "../core/support/panel-fixture.js"
import { connectionTo, HostedFixture } from "./support/hosted-fixture.js"

const GONE = {
  status: "failed",
  engine: { name: "shop-dev", environment: "local", host: "localhost:8080" },
  problem: {
    title: "Pulse has no engine named shop-dev.",
    detail:
      "Check your project file and your CLI config. This view keeps what you set and reads shop-dev again once Pulse lists it.",
    canEditConnection: false,
  },
}

interface LiveInstance {
  readonly fixture: HostedFixture<InstancePanel>
  readonly reloaded: PanelFixture
}

async function instanceWith(
  intent: { type: "holdLiveUpdates"; held: true } | { type: "pauseLiveUpdates" },
): Promise<LiveInstance> {
  const engine = panelFixture((runtime) => runtime, { live: "on" })
  const reloaded = panelFixture((runtime) => runtime, { live: "on" })
  const contexts = [engine.context, reloaded.context]
  const fixture = new HostedFixture(connectionTo("shop-dev"), () => {
    const panel = new InstancePanel(engine.context, engine.world.instanceIds["ORD-1001"])
    const rebound = panel.rebound.bind(panel)
    panel.rebound = () => rebound(contexts[1]!)
    return panel
  })
  await fixture.hosted.handle({ type: "ready" })
  await fixture.hosted.handle(intent)
  fixture.attention = "hidden"
  fixture.hosted.attend()
  fixture.reload()
  return { fixture, reloaded }
}

async function backAgain({ fixture, reloaded }: LiveInstance) {
  fixture.attention = "watched"
  fixture.reload(connectionTo("shop-dev"))
  await reloaded.scheduler.advance(30_000)
  const last = reloaded.lastState()
  fixture.hosted.dispose()
  return {
    reads: reloaded.calls.filter((call) => call === "getInstanceDetail").length,
    live: last.status === "ready" ? last.live : undefined,
  }
}

describe("a panel whose engine is gone", () => {
  test("says so, ends its session once and reads nothing", async () => {
    const fixture = HostedFixture.stubbed()
    const { session } = fixture.hosted

    fixture.reload()
    fixture.reload()
    await fixture.hosted.handle({ type: "openWebUi" })
    await fixture.hosted.handle({ type: "refresh" })
    fixture.hosted.attend()
    fixture.hosted.nudgeLocal()
    fixture.hosted.dispose()

    expect(fixture.states).toEqual([GONE, GONE])
    expect(session.handled).toEqual([])
    expect(session.attended).toEqual([])
    expect(session.nudged).toBe(0)
    expect(session.ends).toEqual(["rebound"])
  })

  test("binds again once its engine is back, on the very connection it had", async () => {
    const fixture = HostedFixture.stubbed()
    const first = fixture.hosted.session

    fixture.reload()
    fixture.reload(fixture.connection)
    await fixture.hosted.handle({ type: "ready" })
    fixture.hosted.nudgeLocal()

    const next = fixture.hosted.session
    expect(next).toBe(first.next)
    expect(next.resumed).toBe(1)
    expect(next.handled).toEqual(["ready"])
    expect(next.attended).toEqual(["watched"])
    expect(next.nudged).toBe(1)
  })

  test("answers a page that starts anew with the gone state and ends its editor's hold", async () => {
    const fixture = HostedFixture.stubbed()
    fixture.reload()

    await fixture.hosted.handle({ type: "ready" })

    expect(fixture.states).toEqual([GONE, GONE])
    expect(fixture.hosted.session.intents).toEqual([{ type: "holdLiveUpdates", held: false }])
    expect(fixture.hosted.session.resumed).toBe(0)
  })

  test("answers a page that starts anew beside another one's editor with the gone state alone", async () => {
    const fixture = HostedFixture.stubbed()
    await fixture.hosted.handle({ type: "holdLiveUpdates", held: true }, "left")
    fixture.reload()

    await fixture.hosted.handle({ type: "ready" }, "right")

    expect(fixture.states).toEqual([GONE, GONE])
    expect(fixture.hosted.session.handled).toEqual(["holdLiveUpdates"])
  })

  test.each([
    ["an editor that closed", { type: "holdLiveUpdates", held: false }],
    ["an editor whose page started anew", { type: "ready" }],
  ] as const)("reads live again without the hold of %s in the meantime", async (_, ended) => {
    const instance = await instanceWith({ type: "holdLiveUpdates", held: true })
    await instance.fixture.hosted.handle(ended)

    const { reads, live } = await backAgain(instance)

    expect(reads).toBeGreaterThan(1)
    expect(live).toEqual({ status: "live", everySeconds: 5 })
  })

  test("keeps a pause the person set through a page that starts anew", async () => {
    const instance = await instanceWith({ type: "pauseLiveUpdates" })
    await instance.fixture.hosted.handle({ type: "ready" })

    const { reads, live } = await backAgain(instance)

    expect(reads).toBe(1)
    expect(live).toEqual({ status: "paused", reason: "user" })
  })
})
