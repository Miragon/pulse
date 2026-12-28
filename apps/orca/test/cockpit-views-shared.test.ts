import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test, vi } from "vitest"
import { BpmnProcessId, type InstanceId } from "@miragon/pulse-engine-core"
import { FakeWorld, NEUTRAL_DIAGRAMS } from "@miragon/pulse-engine-core/testing"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import type {
  DefinitionView,
  MigrationView,
  PanelState,
} from "@miragon/pulse-runtime-view/protocol"
import { ViewHandles } from "../src/worker/view-handles.js"
import { ViewsFixture } from "./views-fixture.js"

const NO_LOCAL_FILES = {
  models: {
    modelOf: () => Promise.resolve(undefined),
    elementIn: () => Promise.resolve(undefined),
  },
  code: { locate: () => Promise.resolve(undefined) },
}
const { world } = FakeWorld.seed()
const FIRST = world.instanceIds["ORD-1001"]
const SECOND = world.instanceIds["ORD-1002"]
const VERSION_ONE = world.definitionIds["order@1"]
const ORDER = BpmnProcessId("pulse-order")

afterEach(() => {
  vi.useRealTimers()
})

function viewOf(fixture: ViewsFixture, frame: string): unknown {
  const posted = fixture.statesFor(frame) as { message: { state: PanelState } }[]
  const state = posted.at(-1)?.message.state
  return state?.status === "ready" ? state.view : undefined
}

function profile(fixture: ViewsFixture, name: string, endpoint: string): Connection {
  return {
    ...fixture.connection,
    target: { ...fixture.connection.target, name, endpoint },
    badge: { ...fixture.connection.badge, name },
    commands: fixture.engine,
  }
}

async function selected(fixture: ViewsFixture, engine: string): Promise<void> {
  const handle = {
    pulse: 1,
    engine,
    view: "definition",
    bpmnProcessId: ORDER,
    definitionId: VERSION_ONE,
  }
  await fixture.views.attach(engine, JSON.stringify(handle))
  await fixture.views.intent(engine, { type: "ready" })
  await fixture.views.intent(engine, {
    type: "toggleInstances",
    ids: [FIRST, SECOND],
    selected: true,
  })
}

async function opened(fixture: ViewsFixture, origin: string): Promise<string> {
  const request = {
    engine: "local",
    view: "definition",
    bpmnProcessId: ORDER,
    definitionId: VERSION_ONE,
  } as const
  await fixture.views.open(request, origin)
  await fixture.views.attach("frame", JSON.stringify({ pulse: 1, ...request }))
  await fixture.views.intent("frame", { type: "ready" })
  await fixture.views.intent("frame", { type: "toggleInstances", ids: [FIRST], selected: true })
  return ViewHandles.keyOf(request)
}

describe("two profiles of one engine", () => {
  test("share the bulk run of a process, so the second one starts none beside it", async () => {
    vi.useFakeTimers()
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    fixture.engines.set("dev", profile(fixture, "dev", "http://localhost:8080/engine-rest"))
    fixture.engines.set("ops", profile(fixture, "ops", "http://LOCALHOST:8080/engine-rest/"))
    const cancel = vi.spyOn(fixture.engine, "cancelInstances")
    await selected(fixture, "dev")
    await selected(fixture, "ops")

    const startBulk = { type: "startBulk", action: "cancelInstances" }
    await fixture.views.intent("dev", startBulk)
    await fixture.views.intent("ops", startBulk)

    expect(cancel).toHaveBeenCalledOnce()
    expect(fixture.confirmBulk).toHaveBeenCalledOnce()
    expect((viewOf(fixture, "ops") as DefinitionView).selection?.blockedBy).toBe(
      "Wait until cancelling 2 instances ends",
    )
    fixture.views.dispose()
  })
})

describe("a migration that is open already", () => {
  test("takes over the new selection when it is opened again", async () => {
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    const open = (...instanceIds: InstanceId[]) =>
      fixture.views.openMigration(
        "local",
        { bpmnProcessId: ORDER, sourceDefinitionId: VERSION_ONE, instanceIds },
        "local/local processes.pulse-view",
      )
    await open(FIRST)
    const handle = { pulse: 1, engine: "local", view: "migration", bpmnProcessId: ORDER }
    await fixture.views.attach("frame", JSON.stringify(handle))
    await fixture.views.intent("frame", { type: "ready" })
    expect((viewOf(fixture, "frame") as MigrationView).count).toBe(1)

    await open(FIRST, SECOND)

    await vi.waitFor(() => {
      expect((viewOf(fixture, "frame") as MigrationView).count).toBe(2)
    })
    fixture.views.dispose()
  })
})

describe("a model that is open already", () => {
  test("is compared again with the file's current content when it is opened again", async () => {
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    const modelPath = join(await mkdtemp(join(tmpdir(), "pulse-model-")), "order.bpmn")
    await writeFile(modelPath, NEUTRAL_DIAGRAMS.order)
    const request = { engine: "local", view: "model", bpmnProcessId: ORDER, modelPath } as const
    const comparison = () => (viewOf(fixture, "frame") as DefinitionView).notices[0]?.title
    await fixture.views.open(request)
    await fixture.views.attach("frame", JSON.stringify({ pulse: 1, ...request }))
    await fixture.views.intent("frame", { type: "ready" })
    expect(comparison()).toBe("order.bpmn matches the deployed v2.")

    await writeFile(modelPath, "<changed/>")
    await fixture.views.open(request)

    await vi.waitFor(() => {
      expect(comparison()).toBe("order.bpmn differs from every deployed version.")
    })
    fixture.views.dispose()
  })
})

describe("a link whose tab Orca can't open", () => {
  test("is logged, for a migration and for the way back too", async () => {
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    fixture.engines.set("local", profile(fixture, "local", "http://localhost:8080/engine-rest"))
    const engine = { engine: "local", view: "engine" } as const
    const origin = ViewHandles.keyOf(engine)
    await fixture.views.open(engine)
    await fixture.views.attach("origin", JSON.stringify({ pulse: 1, ...engine }))
    const key = await opened(fixture, origin)
    fixture.openFails = true

    await fixture.views.intent("frame", { type: "openMigration" })
    fixture.views.goBack(key)

    await vi.waitFor(() => {
      expect(fixture.orca.logs).toEqual([
        "open migration failed: Error: no workspace",
        "open engine failed: Error: no workspace",
      ])
    })
    fixture.views.dispose()
  })
})

describe("two tabs that attach to one handle at once", () => {
  test("share one view, so each of them gets its state", async () => {
    const fixture = new ViewsFixture(NO_LOCAL_FILES)
    const handle = JSON.stringify({ pulse: 1, engine: "local", view: "engine" })

    await Promise.all([fixture.views.attach("left", handle), fixture.views.attach("right", handle)])
    await fixture.views.intent("left", { type: "ready" })

    expect(fixture.statesFor("left").length).toBeGreaterThan(0)
    expect(fixture.statesFor("right")).toHaveLength(fixture.statesFor("left").length)
    fixture.views.dispose()
  })
})
