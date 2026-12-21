/**
 * The version whose variable names a Camunda 7 engine's instance list offers for its conditions
 * (`namesDefinitionId`), through the feed over the cockpit's tenant world on a loopback engine:
 * the latest of the process the list reads, its tenant's where the list is narrowed to one, else
 * the one its key names on every surface (`ProcessTenants`: without a tenant where the key has a
 * version without one, else its first tenant by id), the same without conditions and by them
 * (the shared screens' list, a cluster's); none for the engine-wide list. A key's newest version
 * that names no tenant asks for nothing more, and a failed read of the key's process leaves it
 * null, never the list's failure (invariant 7).
 */

import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { resolveRuntimeEngine } from "../lib/engine/resolve-engine.js"
import { clientFor, registryFor, startFakeEngine } from "../tools/test-support/fake-engine.js"
import { buildProcessInstancesData } from "./cockpit-data.js"
import {
  closeTenantWorldsAfterEach,
  KEY,
  NONE,
  NORTH,
  SOUTH_2,
  tenantWorld,
  type Version,
} from "./cockpit-tenants.test-support.js"
import { processInstancesFeed } from "./route-feeds.js"

closeTenantWorldsAfterEach()

const FEED_INPUT = z.object(processInstancesFeed.shape)

const BY_ROUTE = [{ name: "route", operator: "equals", value: "review" }]

const SOUTH_1: Version = { ...SOUTH_2, id: "label:1:south", version: 1 }

/** The feed of the tenant world of `versions` on a loopback engine, and its requests. */
async function feedOf(versions?: readonly Version[]) {
  const world = await tenantWorld(versions)
  const resolved = resolveRuntimeEngine("fake", registryFor(world.engine))
  const list = (args: Record<string, unknown>) =>
    processInstancesFeed.read(FEED_INPUT.parse(args), resolved, {
      healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    })
  return { ...world, list }
}

describe("the version a Camunda 7 instance list names for its variable names", () => {
  it.each([
    ["without a tenant, the key's process without one", undefined, NONE.id],
    ["narrowed to north, north's latest", "north", NORTH.id],
    ["narrowed to south, south's latest", "south", SOUTH_2.id],
    ["narrowed to the runs in none, the process without one", null, NONE.id],
  ])("%s, the same without conditions and by them", async (_, onlyTenant, expected) => {
    const { list } = await feedOf()
    const asked = { processDefinitionKey: KEY, ...(onlyTenant === undefined ? {} : { onlyTenant }) }

    const plain = await list(asked)
    const byConditions = await list({ ...asked, variables: BY_ROUTE })

    expect(plain.namesDefinitionId).toBe(expected)
    expect(byConditions.namesDefinitionId).toBe(expected)
  })

  it("names the first tenant by id where the key has no version without one", async () => {
    const { list } = await feedOf([NORTH, SOUTH_1, SOUTH_2])

    const plain = await list({ processDefinitionKey: KEY })
    const byConditions = await list({ processDefinitionKey: KEY, variables: BY_ROUTE })

    expect([plain.namesDefinitionId, byConditions.namesDefinitionId]).toEqual([NORTH.id, NORTH.id])
  })

  it("reads the key's process only where its newest version names a tenant", async () => {
    const latestReads = (queries: readonly Record<string, string>[]) =>
      queries.filter((query) => query.latestVersion === "true")
    const plain = await feedOf([{ ...NONE, version: 2 }, NORTH])
    await plain.list({ processDefinitionKey: KEY })
    const tenanted = await feedOf([SOUTH_1, SOUTH_2])
    const data = await tenanted.list({ processDefinitionKey: KEY })

    expect(latestReads(plain.queriesOf("/process-definition"))).toHaveLength(1)
    expect(data.namesDefinitionId).toBe(SOUTH_2.id)
    expect(latestReads(tenanted.queriesOf("/process-definition"))).toEqual([
      expect.objectContaining({ maxResults: "1" }),
      expect.not.objectContaining({ maxResults: expect.anything() as unknown }),
    ])
  })

  it("names none for the engine-wide list", async () => {
    const { list } = await feedOf()

    expect((await list({})).namesDefinitionId).toBeNull()
  })

  it("leaves it null where the key's process cannot be read, and lists on", async () => {
    const engine = await startFakeEngine({}, (request) => {
      if (request.path.endsWith("/count")) return { body: { count: 0 } }
      if (request.path !== "/process-definition") return { body: [] }
      return request.query.maxResults === "1"
        ? { body: [{ id: SOUTH_2.id, key: KEY, version: 2, tenantId: "south" }] }
        : { status: 500, body: { message: "down" } }
    })
    try {
      const data = await buildProcessInstancesData(clientFor(engine), "fake", {
        processDefinitionKey: KEY,
      })

      expect(data.namesDefinitionId).toBeNull()
      expect(data.processDefinitionKey).toBe(KEY)
    } finally {
      await engine.close()
    }
  })
})
