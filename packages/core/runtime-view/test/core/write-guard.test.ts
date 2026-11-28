import type { ProcessCommands } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import type { InstanceView, PanelState, WebviewIntent } from "../../src/core/protocol/index.js"
import { panelFixture } from "./support/panel-fixture.js"

const CHARGE = "Activity_ChargePayment"
const REVIEW = "Activity_ReviewOrder"

function readyView(state: PanelState): InstanceView {
  if (state.status !== "ready" || state.view.kind !== "instance") {
    throw new Error(`expected a ready instance view, got ${state.status}`)
  }
  return state.view
}

function recording(given: ProcessCommands) {
  return {
    ...given,
    retryIncident: vi.fn((...args: Parameters<ProcessCommands["retryIncident"]>) =>
      given.retryIncident(...args),
    ),
    setVariable: vi.fn((...args: Parameters<ProcessCommands["setVariable"]>) =>
      given.setVariable(...args),
    ),
    moveToken: vi.fn((...args: Parameters<ProcessCommands["moveToken"]>) =>
      given.moveToken(...args),
    ),
  }
}

async function openAskingUntilAnswered() {
  let commands: ReturnType<typeof recording> | undefined
  const fixture = panelFixture((runtime) => runtime, {
    writable: true,
    adaptCommands: (given) => (commands = recording(given)),
  })
  let answer: (confirmed: boolean) => void = () => undefined
  fixture.effects.confirmWrite.mockImplementation(
    () => new Promise<boolean>((resolve) => (answer = resolve)),
  )
  const panel = new InstancePanel(fixture.context, fixture.world.instanceIds["ORD-1002"])
  await panel.handle({ type: "ready" })
  const reply = (confirmed: boolean): void => {
    answer(confirmed)
  }
  return { fixture, panel, commands: commands!, answer: reply }
}

type Write = (view: InstanceView) => WebviewIntent

const WRITES: readonly (readonly [string, Write, "retryIncident" | "setVariable" | "moveToken"])[] =
  [
    [
      "a retry",
      (view) => ({ type: "retryIncident", incidentId: view.incidents[0]!.id }),
      "retryIncident",
    ],
    [
      "a variable change",
      () => ({ type: "setVariable", name: "amount", valueJson: "43" }),
      "setVariable",
    ],
    [
      "a token move",
      () => ({
        type: "moveToken",
        fromElementId: CHARGE,
        toElementId: REVIEW,
        reason: "Charged by hand",
      }),
      "moveToken",
    ],
  ]

describe("a single write whose panel goes away during its confirmation", () => {
  test.each(WRITES)("%s is dropped when the panel closes", async (_name, write, command) => {
    const opened = await openAskingUntilAnswered()
    const writing = opened.panel.handle(write(readyView(opened.fixture.lastState())))
    await vi.waitFor(() => {
      expect(opened.fixture.effects.confirmWrite).toHaveBeenCalledOnce()
    })
    const published = opened.fixture.states.length

    opened.panel.dispose()
    opened.answer(true)
    await writing

    expect(opened.commands[command]).not.toHaveBeenCalled()
    expect(opened.fixture.effects.reportWritten).not.toHaveBeenCalled()
    expect(opened.fixture.effects.reportProblem).not.toHaveBeenCalled()
    expect(opened.fixture.states).toHaveLength(published)
  })

  test.each(WRITES)(
    "%s is dropped when the panel is rebound to another connection",
    async (_name, write, command) => {
      const opened = await openAskingUntilAnswered()
      const writing = opened.panel.handle(write(readyView(opened.fixture.lastState())))
      await vi.waitFor(() => {
        expect(opened.fixture.effects.confirmWrite).toHaveBeenCalledOnce()
      })

      let rebound: ReturnType<typeof recording> | undefined
      const next = panelFixture((runtime) => runtime, {
        writable: true,
        adaptCommands: (given) => (rebound = recording(given)),
      })
      opened.panel.dispose()
      const panel = new InstancePanel(next.context, next.world.instanceIds["ORD-1002"])
      await panel.handle({ type: "ready" })
      opened.answer(true)
      await writing

      expect(opened.commands[command]).not.toHaveBeenCalled()
      expect(rebound?.[command]).not.toHaveBeenCalled()
      expect(opened.fixture.effects.reportWritten).not.toHaveBeenCalled()
      expect(readyView(next.lastState()).write).toBeUndefined()
    },
  )

  test("asks nothing for a panel that closed before the intent arrived", async () => {
    const opened = await openAskingUntilAnswered()
    const view = readyView(opened.fixture.lastState())
    opened.panel.dispose()

    await opened.panel.handle({ type: "retryIncident", incidentId: view.incidents[0]!.id })

    expect(opened.fixture.effects.confirmWrite).not.toHaveBeenCalled()
    expect(opened.commands.retryIncident).not.toHaveBeenCalled()
  })

  test("still writes what the person confirmed while the panel stayed open", async () => {
    const opened = await openAskingUntilAnswered()
    const writing = opened.panel.handle({
      type: "setVariable",
      name: "amount",
      valueJson: "43",
    })
    await vi.waitFor(() => {
      expect(opened.fixture.effects.confirmWrite).toHaveBeenCalledOnce()
    })

    opened.answer(true)
    await writing

    expect(opened.commands.setVariable).toHaveBeenCalledOnce()
    expect(readyView(opened.fixture.lastState()).write?.status).toBe("done")
  })
})
