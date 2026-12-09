import type { ProcessCommands } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { WritePorts } from "../../src/core/panels/write-ports.js"
import type { InstanceView, PanelState } from "../../src/core/protocol/index.js"
import type { EngineCommands } from "../../src/ports/index.js"
import { panelFixture } from "./support/panel-fixture.js"

const ORDER = "ORD-1002"

function instanceView(state: PanelState): InstanceView {
  if (state.status !== "ready" || state.view.kind !== "instance") {
    throw new Error(`expected a ready instance view, got ${state.status}`)
  }
  return state.view
}

async function openOver(takes?: (incidentType: string) => boolean) {
  const retries = (engine: ProcessCommands): EngineCommands => ({
    retryIncident: (id) => engine.retryIncident(id),
    ...(takes === undefined ? {} : { retriesIncidentType: takes }),
  })
  const fixture = panelFixture((runtime) => runtime, { writable: true, adaptCommands: retries })
  const panel = new InstancePanel(fixture.context, fixture.world.instanceIds[ORDER])
  await panel.handle({ type: "ready" })
  const [incident] = instanceView(fixture.lastState()).incidents
  return { fixture, panel, incident }
}

describe("an incident on an engine whose retry port names which incidents it takes", () => {
  test("offers Retry where the rule takes its type", async () => {
    const { incident } = await openOver((type) => type === "failedTask")

    expect(incident?.engineType).toBe("failedTask")
    expect(incident?.retryable).toBe(true)
  })

  test("offers none where the rule leaves its type out, and asks nothing on its intent", async () => {
    const { fixture, panel, incident } = await openOver((type) => type === "JOB_NO_RETRIES")

    expect(incident?.job).toBeDefined()
    expect(incident?.retryable).toBeUndefined()
    await panel.handle({ type: "retryIncident", incidentId: incident?.id ?? "" })
    expect(fixture.effects.confirmWrite).not.toHaveBeenCalled()
  })

  test("offers Retry on every incident that names a job where the port names no rule", async () => {
    const { incident } = await openOver()

    expect(incident?.retryable).toBe(true)
  })

  test("keeps the rule out of the offers the write policy names", () => {
    const takes = (type: string) => type === "JOB_NO_RETRIES"
    const commands: EngineCommands = {
      retryIncident: () => Promise.resolve(),
      retriesIncidentType: takes,
    }

    expect(WritePorts.ofInstance(commands)).toEqual({
      retries: true,
      retriesIncidentType: takes,
      variables: false,
      moves: false,
    })
    expect(WritePorts.offersOf(commands)).toEqual({
      retries: true,
      variables: false,
      moves: false,
      cancels: false,
      migrates: false,
    })
    expect(
      WritePorts.ofInstance({ retriesIncidentType: takes }).retriesIncidentType,
    ).toBeUndefined()
  })
})
