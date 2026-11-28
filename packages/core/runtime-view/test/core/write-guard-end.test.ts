import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import type { AskingPanel, PanelEnd } from "../../src/core/index.js"
import { DefinitionPanel } from "../../src/core/panels/definition-panel.js"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { MigrationPanel } from "../../src/core/panels/migration-panel.js"
import type { Panel } from "../../src/core/panels/panel.js"
import { WriteGuard } from "../../src/core/panels/write-guard.js"
import type { PanelState } from "../../src/core/protocol/index.js"
import { panelFixture, type PanelFixture } from "./support/panel-fixture.js"
import { WaitGate } from "./support/wait-gate.js"

const ORDER = BpmnProcessId("pulse-order")

describe("the write guard", () => {
  test("calls each withdrawal once with the panel's end, and keeps the first end", () => {
    const guard = new WriteGuard()
    const withdrawn: PanelEnd[] = []
    const stopped = vi.fn()
    guard.onEnd((end) => withdrawn.push(end))
    guard.onEnd(stopped)()

    guard.close("rebound")
    guard.close("closed")

    expect(guard.end).toBe("rebound")
    expect(withdrawn).toEqual(["rebound"])
    expect(stopped).not.toHaveBeenCalled()
  })

  test("withdraws at once for a panel that already went away", () => {
    const guard = new WriteGuard()
    guard.close("closed")
    const withdraw = vi.fn()

    guard.onEnd(withdraw)()

    expect(withdraw).toHaveBeenCalledExactlyOnceWith("closed")
  })
})

async function askedPanel(
  fixture: PanelFixture,
  confirm: "confirmWrite" | "confirmBulk",
  start: () => Promise<void>,
): Promise<{ readonly asked: AskingPanel; readonly writing: Promise<void> }> {
  let asked: AskingPanel | undefined
  const hold = (_request: unknown, panel: AskingPanel): Promise<never> => {
    asked = panel
    return new Promise(() => undefined)
  }
  if (confirm === "confirmWrite") fixture.effects.confirmWrite.mockImplementation(hold)
  else fixture.effects.confirmBulk.mockImplementation(hold)
  const writing = start()
  await vi.waitFor(() => {
    expect(asked).toBeDefined()
  })
  return { asked: asked!, writing }
}

function readyState(fixture: PanelFixture): PanelState & { readonly status: "ready" } {
  const state = fixture.lastState()
  if (state.status !== "ready") throw new Error(`expected a ready view, got ${state.status}`)
  return state
}

const ENDS: readonly (readonly [string, (panel: Panel) => void, PanelEnd])[] = [
  [
    "closes",
    (panel) => {
      panel.dispose()
    },
    "closed",
  ],
  [
    "is rebound",
    (panel) => {
      panel.dispose("rebound")
    },
    "rebound",
  ],
]

describe("a panel that goes away while a write asks", () => {
  test.each(ENDS)("tells a single write's dialog when it %s", async (_name, end, expected) => {
    const fixture = panelFixture((runtime) => runtime, { writable: true })
    const panel = new InstancePanel(fixture.context, fixture.world.instanceIds["ORD-1002"])
    await panel.handle({ type: "ready" })
    const { asked } = await askedPanel(fixture, "confirmWrite", () =>
      panel.handle({ type: "setVariable", name: "amount", valueJson: "43" }),
    )
    const withdraw = vi.fn()
    asked.onEnd(withdraw)

    expect(asked.end).toBeUndefined()
    end(panel)

    expect(asked.end).toBe(expected)
    expect(withdraw).toHaveBeenCalledExactlyOnceWith(expected)
  })

  test.each(ENDS)("tells a bulk write's dialog when it %s", async (_name, end, expected) => {
    const fixture = panelFixture((runtime) => runtime, { writable: true })
    const panel = new DefinitionPanel(
      { ...fixture.context, wait: new WaitGate().wait },
      {
        bpmnProcessId: ORDER,
        definitionId: fixture.world.definitionIds["order@1"],
        filter: { scope: "all" },
      },
    )
    await panel.handle({ type: "ready" })
    const state = readyState(fixture)
    const rows = state.view.kind === "definition" ? state.view.instances : []
    const ids = rows.filter((row) => row.businessKey !== "ORD-1003").map((row) => row.id)
    await panel.handle({ type: "toggleInstances", ids, selected: true })
    const { asked } = await askedPanel(fixture, "confirmBulk", () =>
      panel.handle({ type: "startBulk", action: "cancelInstances" }),
    )

    end(panel)

    expect(asked.end).toBe(expected)
  })

  test.each(ENDS)("tells a migration's dialog when it %s", async (_name, end, expected) => {
    const fixture = panelFixture((runtime) => runtime, { writable: true })
    const panel = new MigrationPanel(
      { ...fixture.context, wait: new WaitGate().wait },
      {
        bpmnProcessId: ORDER,
        sourceDefinitionId: fixture.world.definitionIds["order@1"],
        instanceIds: [fixture.world.instanceIds["ORD-1001"], fixture.world.instanceIds["ORD-1002"]],
      },
    )
    await panel.handle({ type: "ready" })
    const { asked } = await askedPanel(fixture, "confirmBulk", () =>
      panel.handle({ type: "startMigration" }),
    )

    end(panel)

    expect(asked.end).toBe(expected)
  })
})
