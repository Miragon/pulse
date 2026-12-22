/**
 * What the cockpit's instance list of a Camunda 8 cluster cannot answer (#767, slice C3), refused
 * with words before anything is read, never dropped: a business key fragment (`businessKeyLike`),
 * a narrowing by suspension (`active`, `suspended`), an offset past the first page or beside the
 * cursor (`firstResult`), a page of another size than 50; and a Camunda 7 engine's list refuses a
 * cluster's cursor (`after`) alike. A key's tenant a cluster lists: the one the view names, else
 * the one its key names, which the answer names where the key holds several; the runs in none
 * of a key without such a process are refused.
 */

import { describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { createEngineRegistry } from "../../lib/engine/resolve-engine.js"
import { createPlugin } from "../../plugin.js"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

type Row = Record<string, unknown>
type Data = Record<string, unknown> & { instances: Row[] }

const CLUSTER = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" as const }
const SHOP = { id: "shop", baseUrl: "http://127.0.0.1:1/engine-rest" }

/** The feed on a server of the cluster and a Camunda 7 engine, whose client asks nothing. */
function serverOver(runtime: () => ProcessRuntime) {
  const built = vi.fn(runtime)
  const client = vi.fn()
  const engines = [CLUSTER, SHOP]
  const registry = createEngineRegistry(engines, () => client as unknown as Client, {
    contractRuntime: () => built,
  })
  const recording = recordingModuleServer()
  createPlugin({ engines, toolset: "read-only" }, registry).register(recording.server)
  const tool = recording.tool(ENGINE_PROCESS_INSTANCES_DATA)
  const call = async (args: Record<string, unknown>) => {
    const result = (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
      isError?: boolean
      content: Array<{ text?: string }>
    }
    return result.isError === true
      ? { error: result.content[0]?.text ?? "" }
      : { data: feedPayload<Data>(result) }
  }
  return { call, built, client }
}

const WORLD = FakeWorld.seedWithTenants()

/** The kit's world with its tenants' instances; pulse-label's process without one left out where `onlyInTenants`. */
function tenantsRuntime(onlyInTenants = false): ProcessRuntime {
  const engine = new FakeEngine(WORLD.state)
  if (!onlyInTenants) return engine
  return new PatchedRuntime(engine, {
    listDefinitions: async () =>
      (await engine.listDefinitions()).filter(
        ({ latest }) => latest.bpmnProcessId !== "pulse-label" || latest.tenantId !== null,
      ),
    listVersions: (id, tenantId) =>
      id === "pulse-label" && tenantId === null
        ? Promise.resolve([])
        : engine.listVersions(id, tenantId),
  })
}

describe("what the instance list of a Camunda 8 cluster refuses", () => {
  it.each([
    [{ businessKeyLike: "ORD" }, "matches a business key whole, never a part of it"],
    [{ active: true }, "without telling suspended ones apart"],
    [{ suspended: true }, "without telling suspended ones apart"],
    [{ firstResult: 50 }, "pages its instances by the cursor of the page before"],
    [{ firstResult: 0, after: "1" }, "pages its instances by the cursor of the page before"],
    [{ maxResults: 20 }, "lists its instances 50 a page"],
  ])("refuses %j with words, reading nothing", async (args, words) => {
    const { call, built } = serverOver(() => new FakeEngine(WORLD.state))
    const answer = await call({ engine: "c8", ...args })
    expect(answer.error).toMatch(/^\[unsupported\] Engine "c8" is a Camunda 8 cluster, which /)
    expect(answer.error).toContain(words)
    expect(built).not.toHaveBeenCalled()
  })

  it("refuses a cursor on a Camunda 7 engine's list without conditions, asking it nothing", async () => {
    const { call, client } = serverOver(() => new FakeEngine(WORLD.state))
    const answer = await call({ engine: "shop", after: "1" })
    expect(answer.error).toBe(
      'Engine "shop" pages its instance list by firstResult, by after only with businessKey or variables, so nothing was read.',
    )
    expect(client).not.toHaveBeenCalled()
  })
})

describe("the tenant a Camunda 8 cluster's list of a key reads", () => {
  it("reads the process its key names and names its tenant where the key holds several", async () => {
    const { call } = serverOver(() => tenantsRuntime())
    const { data } = await call({ engine: "c8", processDefinitionKey: "pulse-label" })
    expect(data).toMatchObject({ processDefinitionKey: "pulse-label", onlyTenant: null })
    expect(data?.instances.every((row) => !("tenantId" in row))).toBe(true)
  })

  it("reads the tenant the view names, across the process's versions there", async () => {
    const { call } = serverOver(() => tenantsRuntime())
    const { data } = await call({
      engine: "c8",
      processDefinitionKey: "pulse-label",
      onlyTenant: WORLD_TENANT.south,
    })
    expect(data).toMatchObject({ onlyTenant: WORLD_TENANT.south, totalCount: 2 })
    expect(
      data?.instances
        .map(({ businessKey, version, tenantId }) => [businessKey, version, tenantId])
        .sort(),
    ).toEqual([
      ["LBL-S-1", 1, WORLD_TENANT.south],
      ["LBL-S-2", 2, WORLD_TENANT.south],
    ])
  })

  it("refuses the runs in none of a key whose process has a tenant, and a tenant it has no version in", async () => {
    const { call } = serverOver(() => tenantsRuntime(true))
    const none = await call({ engine: "c8", processDefinitionKey: "pulse-label", onlyTenant: null })
    expect(none.error).toBe(
      '[UNKNOWN_PROCESS] Process "pulse-label" has no version without a tenant on engine "c8".',
    )
    const elsewhere = await call({
      engine: "c8",
      processDefinitionKey: "pulse-label",
      onlyTenant: "pulse-west",
    })
    expect(elsewhere.error).toBe(
      '[UNKNOWN_PROCESS] Process "pulse-label" has no version in tenant "pulse-west" on engine "c8".',
    )
  })
})
