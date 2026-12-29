import { describe, expect, test } from "vitest"
import { EngineLane, type LocalSources } from "../../src/core/index.js"
import type { PanelState } from "../../src/core/protocol/index.js"
import type { EngineCli, EngineCommands } from "../../src/ports/index.js"
import { connectionTo, HostedFixture } from "./support/hosted-fixture.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const LOADING: PanelState = { status: "loading" } as PanelState
const HOLD = { type: "holdLiveUpdates", held: true } as const
const RELEASE = { type: "holdLiveUpdates", held: false } as const

function blockedLane(): EngineLane {
  return { isBlocked: true } as unknown as EngineLane
}

describe("a panel an editor host opens", () => {
  test("shows each state in turn with the link back to the panel it came from", () => {
    const fixture = HostedFixture.stubbed()
    const { publish } = fixture.hosted.session.context

    publish(LOADING)
    fixture.back = { label: "shop-dev · Processes" }
    publish(LOADING)

    expect(fixture.messages).toEqual([
      { type: "state", revision: 1, state: LOADING },
      { type: "state", revision: 2, state: LOADING, back: { label: "shop-dev · Processes" } },
    ])
  })

  test("reads through the engine's connection, with the bulk runs every profile of it shares", () => {
    const commands = {} as EngineCommands
    const cli = {} as EngineCli
    const sources = {} as LocalSources
    const connection = connectionTo("shop-dev", { commands, cli })
    const { hosted, hosting, effects } = HostedFixture.stubbed(connection, sources)
    const { context } = hosted.session
    const otherProfile = { ...LOCAL_TARGET, name: "shop-ops" }

    expect(context).toMatchObject({ engine: connection.badge })
    expect(context.commands).toBe(commands)
    expect(context.cli).toBe(cli)
    expect(context.sources).toBe(sources)
    expect(context.live?.lane).toBe(connection.lane)
    expect(context.bulkRuns).toBe(hosting.bulkRuns.of(otherProfile))
    expect(context.now()).toBeInstanceOf(Date)
    expect(effects).toEqual([{ engine: "shop-dev" }])
  })

  test("names no commands, CLI or local files the connection and the host do not have", () => {
    const { context } = HostedFixture.stubbed().hosted.session

    expect(context).not.toHaveProperty("commands")
    expect(context).not.toHaveProperty("cli")
    expect(context).not.toHaveProperty("sources")
  })

  test("logs its live updates under the engine's name", () => {
    const { hosted, logged } = HostedFixture.stubbed()

    hosted.session.context.live?.log("paused")

    expect(logged).toEqual(["shop-dev: paused"])
  })

  test("reads again after a saved model on a local engine alone", () => {
    const local = HostedFixture.stubbed().hosted
    const badge = { name: "shop", environment: "production", host: "shop.example" } as const
    const remote = HostedFixture.stubbed(connectionTo("shop", { badge })).hosted

    local.nudgeLocal()
    remote.nudgeLocal()

    expect(local.session.nudged).toBe(1)
    expect(remote.session.nudged).toBe(0)
  })

  test("tells its session how closely it is watched, or what the host knows better", () => {
    const fixture = HostedFixture.stubbed()
    fixture.attention = "background"

    fixture.hosted.attend()
    fixture.hosted.attend("watched")

    expect(fixture.hosted.session.attended).toEqual(["background", "watched"])
  })
})

describe("a panel whose engines reload", () => {
  test("resumes on the new connection for the page it keeps, then says how it is watched", () => {
    const fixture = HostedFixture.stubbed()
    const first = fixture.hosted.session
    const reloaded = connectionTo("shop-dev")

    fixture.reload(reloaded)
    const next = fixture.hosted.session
    fixture.hosted.dispose()

    expect(next).toBe(first.next)
    expect(next.context.live?.lane).toBe(reloaded.lane)
    expect(next.resumed).toBe(1)
    expect(next.handled).toEqual([])
    expect(next.attended).toEqual(["watched"])
    expect(first.ends).toEqual(["rebound"])
    expect(next.ends).toEqual(["closed"])
  })

  test("keeps its session on the same connection and says again how it is watched", () => {
    const fixture = HostedFixture.stubbed()
    const { session } = fixture.hosted
    fixture.attention = "hidden"

    fixture.reload(fixture.connection)

    expect(fixture.hosted.session).toBe(session)
    expect(session.attended).toEqual(["hidden"])
    expect(session.resumed).toBe(0)
    expect(session.ends).toEqual([])
  })

  test.each([
    ["nobody sees it", { shown: false, lane: new EngineLane() }],
    ["the engine refused the login", { shown: true, lane: blockedLane() }],
  ])("reads nothing on the new connection while %s", (_, { shown, lane }) => {
    const fixture = HostedFixture.stubbed()
    fixture.shown = shown
    fixture.attention = "hidden"

    fixture.reload(connectionTo("shop-dev", { lane }))

    expect(fixture.hosted.session.resumed).toBe(0)
    expect(fixture.hosted.session.attended).toEqual(["hidden"])
  })

  test("moves to another engine the host names", () => {
    const fixture = HostedFixture.stubbed()
    const other = connectionTo("shop-test")

    fixture.hosted.rebind(other)
    fixture.reload(other)

    expect(fixture.hosted.session.context.engine).toBe(other.badge)
    expect(fixture.states).toEqual([])
  })
})

describe("the pages that show one panel", () => {
  test("hold its live updates until the last of them lets go", async () => {
    const { hosted } = HostedFixture.stubbed()

    await hosted.handle(HOLD, "left")
    await hosted.handle(HOLD, "right")
    await hosted.handle(RELEASE, "left")
    hosted.pageClosed("right")
    hosted.pageClosed("left")

    expect(hosted.session.intents).toEqual([HOLD, HOLD, HOLD, RELEASE])
  })

  test("start anew without ending the hold of another page", async () => {
    const { hosted } = HostedFixture.stubbed()
    await hosted.handle(HOLD, "left")

    await hosted.handle({ type: "ready" }, "right")
    expect(hosted.session.handled).toEqual(["holdLiveUpdates"])
    expect(hosted.session.resumed).toBe(1)

    await hosted.handle({ type: "ready" }, "left")
    expect(hosted.session.handled).toEqual(["holdLiveUpdates", "ready"])
    expect(hosted.session.resumed).toBe(1)
  })
})
