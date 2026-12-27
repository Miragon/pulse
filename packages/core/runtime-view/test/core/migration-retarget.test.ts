import {
  BpmnProcessId,
  RuntimeError,
  type DefinitionId,
  type InstanceId,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import { MigrationPanel } from "../../src/core/panels/migration-panel.js"
import { panelFixture } from "./support/panel-fixture.js"

const ORDER = BpmnProcessId("pulse-order")
const LABEL = BpmnProcessId("pulse-label")

function targetOf(
  bpmnProcessId: BpmnProcessId,
  sourceDefinitionId: DefinitionId,
  instanceId: InstanceId,
) {
  return { bpmnProcessId, sourceDefinitionId, instanceIds: [instanceId] }
}

async function openOnFirstVersion() {
  const reads = { failing: false }
  const fixture = panelFixture((runtime) => {
    return new PatchedRuntime(runtime, {
      getElementStatistics: (definitionId) =>
        reads.failing
          ? Promise.reject(new RuntimeError("unreachable", "connect ECONNREFUSED"))
          : runtime.getElementStatistics(definitionId),
    })
  })
  const { definitionIds, instanceIds } = fixture.world
  const first = targetOf(ORDER, definitionIds["order@1"], instanceIds["ORD-1001"])
  const second = targetOf(ORDER, definitionIds["order@2"], instanceIds["ORD-2001"])
  const panel = new MigrationPanel(fixture.context, first)
  await panel.handle({ type: "ready" })
  return { fixture, panel, reads, second }
}

const SECOND_SHOWN = { status: "ready", view: { count: 1, source: { version: 2 } } }

describe("an open migration that takes over a selection", () => {
  test("of another tenant's process shows that tenant's versions", async () => {
    const { state, tenantWorld } = FakeWorld.seedWithTenants()
    const { definitionIds, instanceIds } = tenantWorld
    const fixture = panelFixture(() => new FakeEngine(state))
    const north = targetOf(LABEL, definitionIds["north/label@1"], instanceIds["LBL-N-1"])
    const south = targetOf(LABEL, definitionIds["south/label@1"], instanceIds["LBL-S-1"])
    const panel = new MigrationPanel(fixture.context, north)
    await panel.handle({ type: "ready" })

    await panel.retarget(south)

    expect(fixture.lastState()).toMatchObject({
      status: "ready",
      view: { count: 1, source: { version: 1 }, target: { version: 2 } },
    })
  })

  test("keeps it through a failed read, so a refresh shows it", async () => {
    const { fixture, panel, reads, second } = await openOnFirstVersion()
    reads.failing = true
    await panel.retarget(second)
    expect(fixture.lastState()).toMatchObject({ status: "failed" })
    reads.failing = false

    await panel.handle({ type: "refresh" })

    expect(fixture.lastState()).toMatchObject(SECOND_SHOWN)
  })

  test("keeps it when the engines reload before it is read", async () => {
    const { fixture, panel, second } = await openOnFirstVersion()
    const reading = panel.retarget(second)

    const next = panel.rebound(fixture.context)
    panel.dispose("rebound")
    await reading
    await next.resumeKept()

    expect(fixture.lastState()).toMatchObject(SECOND_SHOWN)
  })
})
