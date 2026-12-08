import { BpmnProcessId, type ProcessCommands } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionPanel } from "../../src/core/panels/definition-panel.js"
import { InstancePanel } from "../../src/core/panels/instance-panel.js"
import { MigrationPanel } from "../../src/core/panels/migration-panel.js"
import { WritePorts } from "../../src/core/panels/write-ports.js"
import type { DefinitionView, InstanceView, PanelState } from "../../src/core/protocol/index.js"
import type { EngineCommands } from "../../src/ports/index.js"
import { panelFixture } from "./support/panel-fixture.js"
import { WaitGate } from "./support/wait-gate.js"

const ORDER = BpmnProcessId("pulse-order")
const CHARGE = "Activity_ChargePayment"
const REVIEW = "Activity_ReviewOrder"

type Ports = (engine: ProcessCommands) => EngineCommands

const RETRIES: Ports = (engine) => ({ retryIncident: (id) => engine.retryIncident(id) })
const CHANGES: Ports = (engine) => ({ setVariable: (id, change) => engine.setVariable(id, change) })
const MOVES: Ports = (engine) => ({ moveToken: (id, move) => engine.moveToken(id, move) })
const CANCELS: Ports = (engine) => ({
  cancelInstances: (ids, options) => engine.cancelInstances(ids, options),
  stopBulkOperation: (id) => engine.stopBulkOperation(id),
})
const MIGRATIONS: Ports = (engine) => ({
  migrateInstances: (plan, ids) => engine.migrateInstances(plan, ids),
})

function viewOf<Kind extends "instance" | "definition">(
  state: PanelState,
  kind: Kind,
): Extract<InstanceView | DefinitionView, { kind: Kind }> {
  if (state.status !== "ready" || state.view.kind !== kind) {
    throw new Error(`expected a ready ${kind} view, got ${state.status}`)
  }
  return state.view as Extract<InstanceView | DefinitionView, { kind: Kind }>
}

async function openInstance(ports: Ports) {
  const fixture = panelFixture((runtime) => runtime, { writable: true, adaptCommands: ports })
  const panel = new InstancePanel(fixture.context, fixture.world.instanceIds["ORD-1002"])
  await panel.handle({ type: "ready" })
  return { fixture, panel, view: () => viewOf(fixture.lastState(), "instance") }
}

async function selectOnDefinition(ports: Ports) {
  const fixture = panelFixture((runtime) => runtime, { writable: true, adaptCommands: ports })
  const panel = new DefinitionPanel(fixture.context, {
    bpmnProcessId: ORDER,
    definitionId: fixture.world.definitionIds["order@1"],
  })
  await panel.handle({ type: "ready" })
  const view = () => viewOf(fixture.lastState(), "definition")
  const ids = view().instances.map((row) => row.id)
  await panel.handle({ type: "toggleInstances", ids, selected: true })
  return { fixture, panel, view }
}

async function startMigration(ports: Ports) {
  const fixture = panelFixture((runtime) => runtime, { writable: true, adaptCommands: ports })
  const panel = new MigrationPanel(
    { ...fixture.context, wait: new WaitGate().wait },
    {
      bpmnProcessId: ORDER,
      sourceDefinitionId: fixture.world.definitionIds["order@1"],
      instanceIds: [fixture.world.instanceIds["ORD-1001"], fixture.world.instanceIds["ORD-1002"]],
    },
  )
  await panel.handle({ type: "ready" })
  await panel.handle({ type: "startMigration" })
  return fixture.effects.confirmBulk
}

describe("an instance on an engine that answers some write ports", () => {
  test("offers a retry alone where the engine retries incidents alone", async () => {
    const { fixture, panel, view } = await openInstance(RETRIES)

    expect(view().incidents[0]?.retryable).toBe(true)
    expect(view().variables.every((row) => row.editor === undefined)).toBe(true)
    expect(view().moves).toBeUndefined()

    await panel.handle({ type: "setVariable", name: "amount", valueJson: "1" })
    await panel.handle({
      type: "moveToken",
      fromElementId: CHARGE,
      toElementId: REVIEW,
      reason: "Charged by hand",
    })
    expect(fixture.effects.confirmWrite).not.toHaveBeenCalled()
  })

  test("offers editing alone where the engine changes variables alone", async () => {
    const { fixture, panel, view } = await openInstance(CHANGES)

    expect(view().variables.some((row) => row.editor !== undefined)).toBe(true)
    expect(view().incidents[0]?.retryable).toBeUndefined()
    expect(view().moves).toBeUndefined()

    await panel.handle({ type: "retryIncident", incidentId: view().incidents[0]!.id })
    expect(fixture.effects.confirmWrite).not.toHaveBeenCalled()
  })

  test("offers moves alone where the engine moves tokens alone", async () => {
    const { view } = await openInstance(MOVES)

    expect(view().moves?.[0]?.fromElementId).toBe(CHARGE)
    expect(view().incidents[0]?.retryable).toBeUndefined()
    expect(view().variables.every((row) => row.editor === undefined)).toBe(true)
  })
})

describe("a version on an engine that answers some write ports", () => {
  test("offers a selection to cancel, without a migration, where the engine cancels alone", async () => {
    const { view } = await selectOnDefinition(CANCELS)

    expect(view().selection?.offers.map((offer) => offer.action)).toEqual(["cancelInstances"])
    expect(view().selection).not.toHaveProperty("migration")
  })

  test("offers no selection where the engine migrates but cannot cancel or stop in bulk", async () => {
    const { fixture, panel, view } = await selectOnDefinition(MIGRATIONS)

    expect(view().selection).toBeUndefined()
    expect(view().instances.some((row) => row.selectable === true)).toBe(false)

    await panel.handle({ type: "openMigration" })
    await panel.handle({ type: "startBulk", action: "cancelInstances" })
    expect(fixture.effects.openMigration).not.toHaveBeenCalled()
    expect(fixture.effects.confirmBulk).not.toHaveBeenCalled()
  })

  test("offers a migration where the engine migrates and cancels in bulk", async () => {
    const { view } = await selectOnDefinition((engine) => ({
      ...CANCELS(engine),
      ...MIGRATIONS(engine),
    }))

    expect(view().selection?.migration).toBe("Migrate to version…")
  })
})

describe("a migration on an engine that answers some write ports", () => {
  test("starts nothing where the engine migrates but cannot stop the run in bulk", async () => {
    expect(await startMigration(MIGRATIONS)).not.toHaveBeenCalled()
  })

  test("asks to migrate where the engine migrates and cancels in bulk", async () => {
    const both: Ports = (engine) => ({ ...CANCELS(engine), ...MIGRATIONS(engine) })
    expect(await startMigration(both)).toHaveBeenCalledOnce()
  })
})

describe("which writes an engine's commands answer", () => {
  test("reads each port by its own methods, a migration with the bulk Stop", () => {
    expect(WritePorts.ofInstance(undefined)).toEqual({
      retries: false,
      variables: false,
      moves: false,
    })
    expect(WritePorts.cancels(undefined)).toBe(false)
    expect(WritePorts.migrates(undefined)).toBe(false)
    const migrations = MIGRATIONS({} as ProcessCommands)
    expect(WritePorts.migrates(migrations)).toBe(false)
    expect(WritePorts.cancels(migrations)).toBe(false)
    const both = { ...CANCELS({} as ProcessCommands), ...migrations }
    expect(WritePorts.migrates(both)).toBe(true)
    expect(WritePorts.ofInstance(both)).toEqual({ retries: false, variables: false, moves: false })
  })
})
