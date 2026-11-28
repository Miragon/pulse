import { PatchedCommands, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import {
  BpmnProcessId,
  type InstanceCount,
  type InstanceFilter,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionPanel } from "../../src/core/panels/definition-panel.js"
import type { DefinitionView, PanelState } from "../../src/core/protocol/index.js"
import { panelFixture, type PanelFixture } from "./support/panel-fixture.js"

const ORDER = BpmnProcessId("pulse-order")

function readyView(state: PanelState): DefinitionView {
  if (state.status !== "ready" || state.view.kind !== "definition") {
    throw new Error(`expected a ready definition view, got ${state.status}`)
  }
  return state.view
}

function withIncident(filter: InstanceFilter): boolean {
  return filter.withIncident === true
}

function countedWithIncident(count: InstanceCount) {
  return (runtime: ProcessRuntime) =>
    new PatchedRuntime(runtime, {
      countInstances: async (filter) =>
        withIncident(filter) ? count : runtime.countInstances(filter),
    })
}

function listedAsPart(runtime: ProcessRuntime) {
  return new PatchedRuntime(runtime, {
    searchInstances: async (filter, page) => {
      const found = await runtime.searchInstances(filter, page)
      return withIncident(filter) ? { ...found, part: true } : found
    },
  })
}

interface Opened {
  readonly fixture: PanelFixture
  readonly panel: DefinitionPanel
  readonly cancelled: string[][]
  view(): DefinitionView
}

async function openOrderV1WithIncidentOfOrd1002(
  adapt: (runtime: ProcessRuntime) => ProcessRuntime,
) {
  const cancelled: string[][] = []
  const fixture = panelFixture(adapt, {
    writable: true,
    adaptCommands: (commands) =>
      new PatchedCommands(commands, {
        cancelInstances: (ids, options) => {
          cancelled.push([...ids])
          return commands.cancelInstances(ids, options)
        },
      }),
  })
  const panel = new DefinitionPanel(
    { ...fixture.context, wait: () => Promise.resolve() },
    {
      bpmnProcessId: ORDER,
      definitionId: fixture.world.definitionIds["order@1"],
      filter: { scope: "withIncident" },
    },
  )
  await panel.handle({ type: "ready" })
  const view = () => readyView(fixture.lastState())
  return { fixture, panel, cancelled, view } satisfies Opened
}

async function selectShown(opened: Opened): Promise<void> {
  await opened.panel.handle({
    type: "toggleInstances",
    ids: opened.view().instances.map((row) => row.id),
    selected: true,
  })
}

describe("a bulk selection over a scope whose count is a lower bound", () => {
  test("offers no select-all, never says all are selected, and cancels only what was picked", async () => {
    const opened = await openOrderV1WithIncidentOfOrd1002(
      countedWithIncident({ count: 600, atLeast: true }),
    )
    await selectShown(opened)

    expect(opened.view().selection).toMatchObject({ count: 1, allMatching: false })
    expect(opened.view().selection).not.toHaveProperty("matching")

    await opened.panel.handle({ type: "selectMatching" })
    expect(opened.view().selection).toMatchObject({ count: 1, allMatching: false })
    expect(opened.view().selection).not.toHaveProperty("matching")

    await opened.panel.handle({ type: "startBulk", action: "cancelInstances" })
    expect(opened.fixture.effects.confirmBulk.mock.calls[0]?.[0]).toMatchObject({
      count: 1,
      selected: 1,
    })
    expect(opened.cancelled).toEqual([[opened.fixture.world.instanceIds["ORD-1002"]]])
  })

  test("words the over-cap note as the bound it is", async () => {
    const opened = await openOrderV1WithIncidentOfOrd1002(
      countedWithIncident({ count: 2500, atLeast: true }),
    )
    await selectShown(opened)
    await opened.panel.handle({ type: "selectMatching" })

    expect(opened.view().selection).toMatchObject({
      count: 1,
      allMatching: false,
      overCap: 2500,
      overCapAtLeast: true,
    })
    expect(opened.view().selection).not.toHaveProperty("matching")
  })

  test("offers no select-all where the engine listed a part, over an exact count", async () => {
    const opened = await openOrderV1WithIncidentOfOrd1002(listedAsPart)
    await selectShown(opened)

    expect(opened.view().instancesPart).toBe(true)
    expect(opened.view().selection).not.toHaveProperty("matching")
    await opened.panel.handle({ type: "selectMatching" })
    expect(opened.view().selection).toMatchObject({ count: 1, allMatching: false })
  })

  test("still selects all of an exact scope the engine listed whole", async () => {
    const opened = await openOrderV1WithIncidentOfOrd1002((runtime) => runtime)
    await opened.panel.handle({ type: "selectMatching" })

    expect(opened.view().instancesPart).toBeUndefined()
    expect(opened.view().selection).toMatchObject({ count: 1, allMatching: true })
  })
})
