/**
 * What the cockpit's instance list of a Camunda 8 cluster reads (#767, slice C3), by the runtime's
 * reads over the kit's tenant world: a key's first page reads the engine's processes once, on the
 * engine screen's floor, and the process its key names on the floor the model's list of the key
 * reads too, so a later page reads its rows alone, also for a key in named tenants alone. The
 * engine's processes name a process and tell a cluster that lists none, so a failure of their read
 * fails no key's list and no list with rows (invariant 7); the whole cluster's list asks for them
 * only where it holds no row and counts none, and there their failure is the list's, which it
 * cannot judge without them. The facts name the tenant a key's list reads where the key holds
 * several.
 */

import { describe, expect, it } from "vitest"
import {
  type InstanceFilter,
  type PageRequest,
  PageCursor,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

type Data = Record<string, unknown> & { instances: Array<Record<string, unknown>> }

const WORLD = FakeWorld.seedWithTenants()

/**
 * The kit's tenant world, pulse-label in its named tenants alone where `named` (its process without
 * one left out), each read of which process a list reads and of its rows logged in `reads`; a first
 * page names a next one.
 */
function loggedRuntime(reads: string[], named: boolean): ProcessRuntime {
  const engine = new FakeEngine(WORLD.state)
  const labelWithout = (id: string, tenantId: string | null) =>
    named && id === "pulse-label" && tenantId === null
  return new PatchedRuntime(engine, {
    listDefinitions: async () => {
      reads.push("listDefinitions")
      const definitions = await engine.listDefinitions()
      return definitions.filter(
        ({ latest }) => !labelWithout(latest.bpmnProcessId, latest.tenantId),
      )
    },
    listVersions: (id, tenantId) => {
      reads.push(`listVersions:${id}:${String(tenantId)}`)
      return labelWithout(id, tenantId) ? Promise.resolve([]) : engine.listVersions(id, tenantId)
    },
    searchInstances: async (filter: InstanceFilter, page: PageRequest) => {
      reads.push(`searchInstances:${String(page.after)}`)
      const { items } = await engine.searchInstances(filter, { limit: page.limit })
      return page.after === undefined ? { items, next: PageCursor("later") } : { items: [] }
    },
  })
}

/** What a read logged of which process a list reads: the engine's processes, a key's versions. */
const processReads = (reads: readonly string[]) =>
  reads.filter((read) => !read.startsWith("searchInstances"))

describe("what a Camunda 8 cluster's list of a key reads", () => {
  it.each([
    ["in named tenants alone", true],
    ["with a process without one", false],
  ])(
    "a key %s: its first page reads the processes once, a later page its rows alone",
    async (_, named) => {
      const reads: string[] = []
      const server = clusterServer(() => loggedRuntime(reads, named))
      const args = { processDefinitionKey: "pulse-label" }
      const first = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, args)) as Data
      expect(first.next).toBe("later")
      expect(processReads(reads).filter((read) => read === "listDefinitions")).toHaveLength(1)
      reads.length = 0
      await server.call(ENGINE_PROCESS_INSTANCES_DATA, { ...args, after: first.next })
      expect(reads).toEqual(["searchInstances:later"])
    },
  )

  it("reads the process its key names on the floor the model's list of the key filled", async () => {
    const reads: string[] = []
    const server = clusterServer(() => loggedRuntime(reads, true))
    await server.call(ENGINE_GET_SCREEN, {
      screen: "instances",
      processDefinitionKey: "pulse-label",
      scope: "running",
    })
    reads.length = 0
    const data = await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: "pulse-label",
    })
    expect(data).toMatchObject({ onlyTenant: WORLD_TENANT.north })
    expect(processReads(reads)).toEqual([])
  })
})

describe("the engine's processes of a Camunda 8 cluster's list", () => {
  const failing =
    (reads: string[], patch: Partial<ProcessRuntime> = {}) =>
    () =>
      worldRuntime({
        listDefinitions: () => {
          reads.push("listDefinitions")
          return Promise.reject(
            new RuntimeError("engineFailure", "[503] The incident search failed (engine c8)"),
          )
        },
        ...patch,
      })
  /** A cluster that runs nothing: its list holds no row and counts none. */
  const runsNothing: Partial<ProcessRuntime> = {
    searchInstances: () => Promise.resolve({ items: [] }),
    countInstances: () => Promise.resolve({ count: 0 }),
  }

  it("never fail the whole cluster's list, which asks for them only where it holds no row", async () => {
    const reads: string[] = []
    const data = (await clusterServer(failing(reads)).call(
      ENGINE_PROCESS_INSTANCES_DATA,
      {},
    )) as Data
    expect(data.instances.length).toBeGreaterThan(0)
    expect(data.totalCount).toEqual(expect.any(Number))
    expect(reads).toEqual([])
  })

  it.each([
    ["a cluster that runs nothing", runsNothing, {}],
    ["a search that matches nothing", {}, { search: "NOPE-1" }],
  ])(
    "fail the whole cluster's list that holds no row where they went unread: %s, unjudged",
    async (_, patch, args) => {
      const reads: string[] = []
      const server = clusterServer(failing(reads, patch))
      const answer = await server.result(ENGINE_PROCESS_INSTANCES_DATA, args)
      expect(answer.isError).toBe(true)
      expect(answer.content[0]?.text).toBe(
        "[engineFailure] [503] The incident search failed (engine c8)",
      )
      expect(reads).toEqual(["listDefinitions"])
    },
  )

  it("never fail a key's list that holds no row: its zeros stay", async () => {
    const reads: string[] = []
    const data = await clusterServer(failing(reads)).call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: "pulse-order",
      search: "NOPE-1",
    })
    expect(data).toMatchObject({
      instances: [],
      totalCount: 0,
      allCount: 0,
      withIncidentCount: 0,
      filters: { search: "NOPE-1" },
    })
  })

  it("never fail a key's list: its name the first row's, the tenant it read named", async () => {
    const reads: string[] = []
    const data = (await clusterServer(failing(reads)).call(ENGINE_PROCESS_INSTANCES_DATA, {
      processDefinitionKey: "pulse-order",
    })) as Data
    expect(data).toMatchObject({
      processDefinitionName: data.instances[0]?.processDefinitionName,
      onlyTenant: null,
      totalCount: expect.any(Number) as unknown,
    })
    expect(data.instances.length).toBeGreaterThan(0)
  })
})

describe("the facts of a Camunda 8 cluster's list of a key", () => {
  it.each([
    ["names the tenant it read where the key holds several", true, { onlyTenant: "pulse-north" }],
    ["names the runs in none as such", false, { withoutTenantId: true }],
  ])("%s", async (_, named, tenant) => {
    const server = clusterServer(() => loggedRuntime([], named))
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "process-instances",
      processDefinitionKey: "pulse-label",
    })
    expect(facts).toMatchObject({ processDefinitionKey: "pulse-label", ...tenant })
  })

  it("names no tenant where the key holds one, whose list is the key's", async () => {
    const server = clusterServer(() => worldRuntime())
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "process-instances",
      processDefinitionKey: "pulse-order",
    })
    expect(facts).not.toHaveProperty("onlyTenant")
    expect(facts).not.toHaveProperty("withoutTenantId")
  })
})
