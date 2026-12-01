/**
 * The cockpit's instance list of a Camunda 8 cluster (#767, slice C3): the instance list's feed
 * and `engine_open_cockpit`'s instances over the engine contract's runtime of a cluster (the kit's
 * fake world, patched per case). Its rows and counts are the model's instance list's
 * (`engine_get_screen` `instances`, the same `InstanceList` over the same reads, D2): a key's
 * across its process's versions in its tenant, the whole engine's without one; a count the
 * cluster stopped at is a lower bound, its suspension unread (null); it pages by the cursor of
 * the page before and counts on its first page alone; its search matches a whole business key.
 * Where the cluster lists no process to the server it counts none (null), never a 0. What it
 * cannot answer, cluster-instances.refusals.test.ts holds.
 */

import { describe, expect, it, vi } from "vitest"
import { type InstanceFilter, type PageRequest, PageCursor } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

type Row = Record<string, unknown>
type Data = Record<string, unknown> & { instances: Row[] }
type ScreenRow = Row & { id: string; definition: Row }

/** The model's instance list of `args`: its rows and its counts. */
async function screenList(server: ReturnType<typeof clusterServer>, args: Record<string, unknown>) {
  const screen = await server.call(ENGINE_GET_SCREEN, { screen: "instances", ...args })
  return screen.data as { rows: ScreenRow[]; counts: Record<string, number>; next: string | null }
}

describe("the instance list of a Camunda 8 cluster", () => {
  it("lists a process across its versions as the model's process list counts it, suspension unread", async () => {
    const server = clusterServer(() => worldRuntime())
    const [list, screen] = await Promise.all([
      server.call(ENGINE_PROCESS_INSTANCES_DATA, { processDefinitionKey: "pulse-order" }),
      screenList(server, { processDefinitionKey: "pulse-order", scope: "running" }),
    ])
    const data = list as Data
    expect(data).toMatchObject({
      processDefinitionKey: "pulse-order",
      processDefinitionName: expect.any(String) as unknown,
      totalCount: screen.counts.running,
      allCount: screen.counts.running,
      withIncidentCount: screen.counts.withIncident,
      suspendedCount: null,
      returnedCount: screen.rows.length,
      next: null,
      engineId: "c8",
    })
    expect(data).not.toHaveProperty("atLeast")
    expect(data).not.toHaveProperty("onlyTenant")
    expect(data.instances.map(({ id }) => id)).toEqual(screen.rows.map(({ id }) => id))
    // Each row names its process and version by their fields, never parsed from an id.
    expect(
      data.instances
        .map(({ processDefinitionKey, version }) => [processDefinitionKey, version])
        .sort(),
    ).toEqual(
      screen.rows.map(({ definition }) => [definition.bpmnProcessId, definition.version]).sort(),
    )
    expect(new Set(data.instances.map(({ version }) => version))).toEqual(new Set([1, 2]))
    expect(data.instances.filter(({ hasIncident }) => hasIncident)).toHaveLength(
      screen.counts.withIncident ?? 0,
    )
  })

  it("lists those with an open incident on its With incident chip, its total the scope's", async () => {
    const server = clusterServer(() => worldRuntime())
    const [list, screen] = await Promise.all([
      server.call(ENGINE_PROCESS_INSTANCES_DATA, { withIncidents: true }),
      screenList(server, { scope: "withIncident" }),
    ])
    const data = list as Data
    expect(data).toMatchObject({
      processDefinitionKey: null,
      totalCount: screen.counts.withIncident,
      withIncidentCount: screen.counts.withIncident,
      filters: { withIncidents: true },
    })
    expect(data.instances.length).toBeGreaterThan(0)
    expect(data.instances.every(({ hasIncident }) => hasIncident === true)).toBe(true)
  })

  it("lists the whole engine without a key, each row naming its process and version", async () => {
    const server = clusterServer(() => worldRuntime())
    const [list, screen] = await Promise.all([
      server.call(ENGINE_PROCESS_INSTANCES_DATA, {}),
      screenList(server, { scope: "running" }),
    ])
    const data = list as Data
    expect(data).toMatchObject({ totalCount: screen.counts.running, processDefinitionName: null })
    expect(
      data.instances.map(({ id, processDefinitionKey }) => [id, processDefinitionKey]),
    ).toEqual(screen.rows.map(({ id, definition }) => [id, definition.bpmnProcessId]))
    expect(
      new Set(data.instances.map(({ processDefinitionKey }) => processDefinitionKey)).size,
    ).toBeGreaterThan(1)
  })

  it("says a count the cluster stopped at as a lower bound, to the view and to the model", async () => {
    const capped = () =>
      worldRuntime({
        countInstances: (filter: InstanceFilter) =>
          Promise.resolve(
            filter.withIncident === true ? { count: 3 } : { count: 10_000, atLeast: true as const },
          ),
      })
    const server = clusterServer(capped)
    const data = await server.call(ENGINE_PROCESS_INSTANCES_DATA, {})
    expect(data).toMatchObject({
      totalCount: 10_000,
      allCount: 10_000,
      withIncidentCount: 3,
      atLeast: ["totalCount", "allCount"],
    })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "process-instances" })
    expect(facts).toMatchObject({
      view: "process-instances",
      totalCount: 10_000,
      totalCountAtLeast: true,
      withIncidentCount: 3,
      suspendedCount: null,
    })
    expect(facts).not.toHaveProperty("withIncidentCountAtLeast")
  })

  it("pages by the cursor of the page before, and counts on its first page alone", async () => {
    const searches: PageRequest[] = []
    const paged = () => {
      const world = worldRuntime()
      return worldRuntime({
        searchInstances: async (filter: InstanceFilter, page: PageRequest) => {
          searches.push(page)
          const { items } = await world.searchInstances(filter, { limit: page.limit })
          return page.after === undefined
            ? { items: items.slice(0, 1), next: PageCursor("1") }
            : { items: items.slice(1) }
        },
      })
    }
    const server = clusterServer(paged)
    const first = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      firstResult: 0,
      maxResults: 50,
    })) as Data
    expect(first).toMatchObject({ next: "1", returnedCount: 1 })
    expect(first.totalCount).toEqual(expect.any(Number))
    const later = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      after: "1",
      maxResults: 50,
    })) as Data
    expect(later).toMatchObject({
      next: null,
      totalCount: null,
      allCount: null,
      withIncidentCount: null,
      suspendedCount: null,
    })
    expect(later.instances.map(({ id }) => id)).not.toContain(first.instances[0]?.id)
    expect(searches.map(({ after, limit }) => [after, limit])).toEqual([
      [undefined, 50],
      ["1", 50],
    ])
  })

  it("searches a whole business key, never a part of one", async () => {
    const server = clusterServer(() => worldRuntime())
    const whole = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      search: " ORD-1002 ",
    })) as Data
    expect(whole.instances.map(({ businessKey }) => businessKey)).toEqual(["ORD-1002"])
    expect(whole).toMatchObject({ totalCount: 1, filters: { search: "ORD-1002" } })
    const part = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, { search: "ORD-100" })) as Data
    expect(part).toMatchObject({ instances: [], totalCount: 0 })
  })

  it("counts none where the cluster lists no process to the server, never a 0, and calls no key not deployed", async () => {
    // A client without read rights gets empty lists: no row, every count 0, no process.
    const searched = vi.fn(() => Promise.resolve({ items: [] }))
    const unlisted = () =>
      worldRuntime({
        listDefinitions: () => Promise.resolve([]),
        searchInstances: searched,
        countInstances: () => Promise.resolve({ count: 0 }),
      })
    const server = clusterServer(unlisted)
    for (const args of [{ processDefinitionKey: "pulse-order" }, {}]) {
      const data = await server.call(ENGINE_PROCESS_INSTANCES_DATA, args)
      expect(data).toMatchObject({
        totalCount: null,
        allCount: null,
        withIncidentCount: null,
        suspendedCount: null,
        returnedCount: 0,
        next: null,
        instances: [],
      })
      // A key's list reads the processes first and nothing more; the whole cluster's its list.
      expect(searched).toHaveBeenCalledTimes("processDefinitionKey" in args ? 0 : 1)
    }
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "process-instances" })
    expect(facts).toMatchObject({ totalCount: null, withIncidentCount: null, suspendedCount: null })
  })
})
