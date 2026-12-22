/**
 * The version whose variable names a Camunda 8 cluster's instance list offers for its conditions
 * (`namesDefinitionId`), over the kit's tenant world: on a key's first page the latest version of
 * the process the list reads, in the tenant the view names, else the one its key names (a process
 * without a tenant first, else its first tenant by id), as the engine's processes name it; none for
 * the whole cluster's list and on a later page, which counts nothing either; and where the engine's
 * processes went unread, none, while the list reads on (invariant 7).
 */

import { describe, expect, it } from "vitest"
import {
  BpmnProcessId,
  type InstanceFilter,
  type PageRequest,
  PageCursor,
  type ProcessRuntime,
  RuntimeError,
  TenantId,
} from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

type Data = Record<string, unknown> & { namesDefinitionId?: string | null }

const WORLD = FakeWorld.seedWithTenants()
const LABEL = "pulse-label"

/**
 * The kit's tenant world, pulse-label in its named tenants alone where `named`; a first page names
 * a next one.
 */
function tenantRuntime(named = false, patch: Partial<ProcessRuntime> = {}): ProcessRuntime {
  const engine = new FakeEngine(WORLD.state)
  const labelWithout = (id: string, tenantId: string | null) =>
    named && id === LABEL && tenantId === null
  return new PatchedRuntime(engine, {
    listDefinitions: async () =>
      (await engine.listDefinitions()).filter(
        ({ latest }) => !labelWithout(latest.bpmnProcessId, latest.tenantId),
      ),
    listVersions: (id, tenantId) =>
      labelWithout(id, tenantId) ? Promise.resolve([]) : engine.listVersions(id, tenantId),
    searchInstances: async (filter: InstanceFilter, page: PageRequest) => {
      const { items } = await engine.searchInstances(filter, { limit: page.limit })
      return page.after === undefined ? { items, next: PageCursor("later") } : { items: [] }
    },
    ...patch,
  })
}

/** The latest version of pulse-label in `tenantId` (null: none), as the world deploys it. */
async function latestOf(tenantId: string | null): Promise<string | undefined> {
  const tenant = tenantId === null ? null : TenantId(tenantId)
  const [latest] = await new FakeEngine(WORLD.state).listVersions(BpmnProcessId(LABEL), tenant)
  return latest?.definition.id
}

describe("the version a Camunda 8 cluster's instance list names for its variable names", () => {
  it.each([
    ["without a tenant, the key's process without one", false, undefined, null],
    ["in named tenants alone, its first tenant by id", true, undefined, WORLD_TENANT.north],
    ["narrowed to a tenant, that tenant's", false, WORLD_TENANT.south, WORLD_TENANT.south],
    ["narrowed to the runs in none, the process without one", false, null, null],
  ])("%s", async (_, named, onlyTenant, tenantRead) => {
    const server = clusterServer(() => tenantRuntime(named))
    const data = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: LABEL,
      ...(onlyTenant === undefined ? {} : { onlyTenant }),
    })) as Data

    const expected = await latestOf(tenantRead)
    expect(expected).toBeDefined()
    expect(data.namesDefinitionId).toBe(expected)
  })

  it("names none on a later page, which counts nothing", async () => {
    const server = clusterServer(() => tenantRuntime())
    const first = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: LABEL,
    })) as Data
    const later = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: LABEL,
      after: first.next,
    })) as Data

    expect(first.namesDefinitionId).toEqual(expect.any(String))
    expect(later.namesDefinitionId).toBeNull()
  })

  it("names none for the whole cluster's list", async () => {
    const data = (await clusterServer(() => tenantRuntime()).call(
      ENGINE_PROCESS_INSTANCES_DATA,
      {},
    )) as Data

    expect(data.namesDefinitionId).toBeNull()
  })

  it("names none where the engine's processes went unread, and lists on", async () => {
    const failing = () =>
      tenantRuntime(false, {
        listDefinitions: () =>
          Promise.reject(new RuntimeError("engineFailure", "[503] The search failed (engine c8)")),
      })
    const data = (await clusterServer(failing).call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: LABEL,
      onlyTenant: WORLD_TENANT.south,
    })) as Data

    expect(data.namesDefinitionId).toBeNull()
    expect(data.totalCount).toEqual(expect.any(Number))
  })
})
