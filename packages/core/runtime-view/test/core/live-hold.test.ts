import { describe, expect, test } from "vitest"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import type { LiveUpdates, PanelState } from "../../src/core/protocol/index.js"
import { panelFixture, type PanelFixture } from "./support/panel-fixture.js"

function liveOf(state: PanelState): LiveUpdates | undefined {
  return state.status === "loading" ? undefined : state.live
}

async function heldInstance(fixture: PanelFixture): Promise<InstancePanel> {
  const panel = new InstancePanel(fixture.context, fixture.world.instanceIds["ORD-1001"])
  await panel.handle({ type: "ready" })
  panel.attend("watched")
  await panel.handle({ type: "holdLiveUpdates", held: true })
  fixture.calls.length = 0
  return panel
}

describe("the hold of an open variable editor or move panel", () => {
  test("survives the tab being hidden and shown again, as Orca keeps a hidden tab's page", async () => {
    const fixture = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await heldInstance(fixture)

    panel.attend("hidden")
    panel.attend("watched")
    await fixture.scheduler.advance(30_000)

    expect(fixture.calls).toEqual([])
    expect(liveOf(fixture.lastState())).toEqual({ status: "paused", reason: "editing" })
  })

  test("ends with a webview that starts anew, as VS Code builds a hidden panel's page again", async () => {
    const fixture = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await heldInstance(fixture)

    panel.attend("hidden")
    panel.attend("watched")
    await panel.handle({ type: "ready" })
    await fixture.scheduler.advance(10_000)

    expect(fixture.calls).toContain("getInstanceDetail")
    expect(liveOf(fixture.lastState())).toEqual({ status: "live", everySeconds: 5 })
  })

  test("ends when the editor closes", async () => {
    const fixture = panelFixture((runtime) => runtime, { live: "on" })
    const panel = await heldInstance(fixture)

    panel.attend("hidden")
    await panel.handle({ type: "holdLiveUpdates", held: false })
    panel.attend("watched")
    await fixture.scheduler.advance(10_000)

    expect(fixture.calls).toContain("getInstanceDetail")
  })
})
