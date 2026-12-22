import { afterEach, describe, expect, it } from "vitest"
import { BpmnProcessId, TenantId } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, WORLD_TENANT } from "@miragon/pulse-engine-core/testing"
import {
  closeTenantWorldsAfterEach,
  KEY,
  NONE,
  NORTH,
  SOUTH_2,
  tenantWorld,
  type Version,
} from "../data/cockpit-tenants.test-support.js"
import { ENGINE_OPEN_COCKPIT } from "../tool-names.js"
import { clusterServer } from "../tools/test-support/cluster-server.js"
import { closeFakeEngines, cockpitOn, dataOf, factsOf } from "./cockpit.test-support.js"

// `engine_open_cockpit` opens the jobs of a key narrowed to a tenant as the cockpit's place names
// them (`onlyTenant`, the jobs' feed's name): a tenant's id, null for the jobs in none, beside the
// key alone, on Camunda 7 and on a Camunda 8 cluster as their reads narrow, so a page's address
// that names the place reopens the list it showed. Its facts name the tenant it read.

afterEach(closeFakeEngines)
closeTenantWorldsAfterEach()

/** The key in three tenants, each with jobs without retries of its own: 3 in none, 1, 5. */
const JOBS: readonly Version[] = [
  { ...NONE, failedJobs: 3 },
  { ...NORTH, failedJobs: 1 },
  { ...SOUTH_2, failedJobs: 5 },
]

/** The tool over the tenant world, each call's input parsed as the SDK parses it first. */
async function onJobsWorld() {
  const world = await tenantWorld(JOBS)
  const { definition, handler } = await cockpitOn([{ id: "solo", baseUrl: world.engine.baseUrl }])
  const open = (args: Record<string, unknown>) =>
    handler(definition.inputSchema.parse(args) as Record<string, unknown>)
  return { ...world, open }
}

const jobs = { view: "jobs", processDefinitionKey: KEY } as const

describe("engine_open_cockpit: the jobs of a key in one tenant on Camunda 7", () => {
  it("narrows them to the tenant onlyTenant names, its facts naming it", async () => {
    const { open, queriesOf, bodiesOf } = await onJobsWorld()
    const result = await open({ ...jobs, onlyTenant: "north" })
    expect(factsOf(result)).toEqual({
      engine: "solo",
      ...jobs,
      onlyTenant: "north",
      totalCount: 1,
      allCount: 1,
      failedCount: 1,
    })
    expect((dataOf(result).start as { view: object }).view).toEqual({
      section: "jobs",
      processDefinitionKey: KEY,
      onlyTenant: "north",
    })
    expect(queriesOf("/job/count").map(({ tenantIdIn }) => tenantIdIn)).toEqual(["north", "north"])
    expect(bodiesOf("/job")).toMatchObject([{ processDefinitionKey: KEY, tenantIdIn: ["north"] }])
  })

  it("narrows them to the jobs in no tenant with null, its facts saying so", async () => {
    const { open, queriesOf } = await onJobsWorld()
    const facts = factsOf(await open({ ...jobs, onlyTenant: null, failedOnly: true }))
    expect(facts).toEqual({
      engine: "solo",
      ...jobs,
      withoutTenantId: true,
      failedOnly: true,
      totalCount: 3,
      allCount: 3,
      failedCount: 3,
    })
    expect(queriesOf("/job/count").every((query) => query.withoutTenantId === "true")).toBe(true)
  })

  it("spans every tenant of the key without it, as before", async () => {
    const { open, queriesOf } = await onJobsWorld()
    const facts = factsOf(await open(jobs))
    expect(facts).toMatchObject({ allCount: 9, failedCount: 9 })
    expect(facts).not.toHaveProperty("onlyTenant")
    expect(facts).not.toHaveProperty("withoutTenantId")
    expect(JSON.stringify(queriesOf("/job/count"))).not.toContain("enant")
  })
})

describe("engine_open_cockpit's input of a list's tenant", () => {
  it("takes it on the jobs beside the key alone, a tenant's id or null", async () => {
    const { definition } = await cockpitOn([{ id: "solo" }])
    const issues = (args: Record<string, unknown>) => {
      const parsed = definition.inputSchema.safeParse(args)
      return parsed.success ? [] : parsed.error.issues.map((i) => [i.path.join("."), i.message])
    }
    expect(issues({ ...jobs, onlyTenant: "north" })).toEqual([])
    expect(issues({ ...jobs, onlyTenant: null })).toEqual([])
    expect(issues({ view: "jobs", onlyTenant: "north" })).toEqual([
      ["onlyTenant", 'view "jobs" takes onlyTenant only beside processDefinitionKey.'],
    ])
    expect(
      issues({ view: "process-instances", processDefinitionKey: KEY, onlyTenant: null }),
    ).toEqual([
      [
        "onlyTenant",
        'view "process-instances" takes no onlyTenant (it takes processDefinitionKey, businessKey, variables).',
      ],
    ])
    expect(issues({ ...jobs, onlyTenant: "" })).toHaveLength(1)
  })
})

describe("engine_open_cockpit: the jobs of a key in one tenant on a Camunda 8 cluster", () => {
  const LABEL = BpmnProcessId("pulse-label")
  /** The kit's tenant world, whose label jobs fail in each tenant. */
  const withTenants = () => new FakeEngine(FakeWorld.seedWithTenants().state)
  const server = () => clusterServer(withTenants)
  const label = { view: "jobs", processDefinitionKey: LABEL } as const

  it("narrows them to the tenant onlyTenant names, and to none with null, as the cluster counts them", async () => {
    const engine = withTenants()
    const [north, none, every] = await Promise.all([
      engine.countJobs({ bpmnProcessId: LABEL, tenantId: TenantId(WORLD_TENANT.north) }),
      engine.countJobs({ bpmnProcessId: LABEL, tenantId: null }),
      engine.countJobs({ bpmnProcessId: LABEL }),
    ])
    expect(every.count).toBeGreaterThan(north.count)
    expect(every.count).toBeGreaterThan(none.count)
    const inNorth = await server().facts(ENGINE_OPEN_COCKPIT, {
      ...label,
      onlyTenant: WORLD_TENANT.north,
    })
    expect(inNorth).toMatchObject({ onlyTenant: WORLD_TENANT.north, allCount: north.count })
    const inNone = await server().facts(ENGINE_OPEN_COCKPIT, { ...label, onlyTenant: null })
    expect(inNone).toMatchObject({ withoutTenantId: true, allCount: none.count })
    expect(inNone).not.toHaveProperty("onlyTenant")
  })
})
