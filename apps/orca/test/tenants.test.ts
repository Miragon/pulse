import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, test, vi } from "vitest"
import { TenantId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import type { ViewRequest } from "../src/protocol.js"
import { EngineRows } from "../src/worker/engine-rows.js"
import { ViewHandles } from "../src/worker/view-handles.js"
import { ConnectionLive } from "./connection-live.js"
import { ViewsFixture } from "./views-fixture.js"

const PLAIN: ViewRequest = { engine: "local", view: "definition", bpmnProcessId: "pulse-order" }
const NORTH: ViewRequest = { ...PLAIN, tenantId: "north" }
const SOUTH: ViewRequest = { ...PLAIN, tenantId: "south" }

function twoTenants(): ProcessRuntime {
  const engine = new FakeEngine(FakeWorld.seed().state)
  return new PatchedRuntime(engine, {
    listDefinitions: async () => {
      const order = (await engine.listDefinitions()).filter(
        ({ latest }) => latest.bpmnProcessId === "pulse-order",
      )
      return [null, TenantId("north"), TenantId("south")].flatMap((tenantId) =>
        order.map((summary) => ({ ...summary, latest: { ...summary.latest, tenantId } })),
      )
    },
  })
}

async function written(request: ViewRequest): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pulse-tenants-"))
  return readFile(await ViewHandles.write(root, request), "utf8")
}

describe("one BPMN process id in two tenants", () => {
  test("is a row for each tenant, which names it", async () => {
    const fixture = new ViewsFixture()
    const connection: Connection = { ...fixture.connection, ...ConnectionLive.of(twoTenants()) }

    const row = await EngineRows.of(connection, true)

    expect(row.definitions.map(({ bpmnProcessId, tenantId }) => [bpmnProcessId, tenantId])).toEqual(
      [
        ["pulse-order", undefined],
        ["pulse-order", "north"],
        ["pulse-order", "south"],
      ],
    )
    expect(row.definitions[0]).not.toHaveProperty("tenantId")
  })

  test("is a view of its own for each tenant, and a handle has the key of its request", async () => {
    const keys = [PLAIN, NORTH, SOUTH].map((request) => ViewHandles.keyOf(request))

    expect(new Set(keys).size).toBe(3)
    const handles = await Promise.all([PLAIN, NORTH, SOUTH].map((request) => written(request)))
    expect(handles.map((text) => ViewHandles.keyOf(ViewHandles.parse(text)!))).toEqual(keys)
  })

  test("is focused in the panel under its tenant and links back to the view it came from", async () => {
    const fixture = new ViewsFixture()
    const engine: ViewRequest = { engine: "local", view: "engine" }
    await fixture.views.attach("engine", await written(engine))
    await fixture.views.open(NORTH, ViewHandles.keyOf(engine))

    await fixture.views.attach("north", await written(NORTH))
    await fixture.views.intent("north", { type: "ready" })

    expect(fixture.views.focusOf("north")).toBe("definition|local|pulse-order|north")
    await vi.waitFor(() => {
      expect(fixture.statesFor("north").at(-1)).toMatchObject({
        message: { back: { label: "local" } },
      })
    })
    fixture.views.dispose()
  })

  test("still opens from a handle written without a tenant", async () => {
    const fixture = new ViewsFixture()
    const handle =
      '{ "pulse": 1, "engine": "local", "view": "definition", "bpmnProcessId": "pulse-order" }'

    expect(await fixture.views.attach("old", handle)).toEqual({ attached: true })
    expect(fixture.views.focusOf("old")).toBe("definition|local|pulse-order")
    fixture.views.dispose()
  })
})
