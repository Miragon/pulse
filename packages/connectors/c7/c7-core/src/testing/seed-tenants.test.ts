import {
  WORLD_TENANT,
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  WORLD_TENANT_WAITING,
} from "@miragon/pulse-engine-core/testing"
import { describe, expect, it } from "vitest"
import type { C7SeedAnswer, C7SeedEngine, C7SeedRequest } from "./c7-world.js"
import { removeC7Deployments, seedC7TenantWorld } from "./seed-tenants.js"

const ROOT = "http://engine.test/engine-rest"
const DIAGRAMS = { label: "<label/>", dispatch: "<dispatch/>", claim: "<claim/>" }
const PLAN = {
  deployments: WORLD_TENANT_DEPLOYMENTS.map(({ alias, process, tenant }) => ({
    alias,
    process,
    tenantId: WORLD_TENANT[tenant],
  })),
  diagrams: DIAGRAMS,
}

function answer(status: number, body?: unknown): C7SeedAnswer {
  return {
    ok: status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(String(body)),
  }
}

/**
 * A C7 engine that answers each deployment with ids of its alias, each start with an id of its
 * business key, an instance's incidents first with none and then with its root incident, an
 * instance's tasks with one (none where it holds no task), and records what it was sent.
 */
class TenantEngine implements C7SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []

  constructor(
    private readonly namesDeployments = true,
    private readonly holdsTasks = true,
  ) {}

  send(url: string, request?: C7SeedRequest): Promise<C7SeedAnswer> {
    const line = `${request?.method ?? "GET"} ${url.slice(ROOT.length)}`
    const body = request?.body ?? ""
    this.sent.push({ line, body })
    if (line.endsWith("/start")) return Promise.resolve(this.started(body))
    if (line.startsWith("GET /incident?")) return Promise.resolve(this.incidentsOf(line))
    if (line.startsWith("GET /task?")) return Promise.resolve(this.tasks())
    if (line !== "POST /deployment/create") return Promise.resolve(answer(200))
    return Promise.resolve(this.deployed(body))
  }

  private started(body: string): C7SeedAnswer {
    const businessKey = (JSON.parse(body) as { businessKey: string }).businessKey
    return answer(200, { id: `instance-of-${businessKey}` })
  }

  private tasks(): C7SeedAnswer {
    return answer(200, this.holdsTasks ? [{ id: "task" }] : [])
  }

  private incidentsOf(line: string): C7SeedAnswer {
    const id = line.slice(line.indexOf("=") + 1)
    const polls = this.sent.filter((each) => each.line === line).length
    return answer(200, polls < 2 ? [] : [{ id, rootCauseIncidentId: id }])
  }

  private deployed(body: string): C7SeedAnswer {
    const alias = /pulse-world-(\S+)/.exec(body)?.[1] ?? ""
    const id = `definition-of-${alias}`
    return answer(200, {
      ...(this.namesDeployments ? { id: `deployment-of-${alias}` } : {}),
      deployedProcessDefinitions: { [id]: { id } },
    })
  }

  wait(): Promise<void> {
    return Promise.resolve()
  }
}

describe("seedC7TenantWorld", () => {
  it("deploys each diagram into its tenant in the plan's order and names the ids by alias", async () => {
    const engine = new TenantEngine()

    const world = await seedC7TenantWorld(engine, PLAN)

    expect(world.definitionIds).toStrictEqual({
      "north/label@1": "definition-of-north/label@1",
      "south/label@1": "definition-of-south/label@1",
      "south/label@2": "definition-of-south/label@2",
      "north/dispatch@1": "definition-of-north/dispatch@1",
      "north/claim@1": "definition-of-north/claim@1",
    })
    expect(world.deploymentIds).toHaveLength(5)
    expect(engine.sent.map(({ body }) => /name="tenant-id"\r\n\r\n(\S+)/.exec(body)?.[1])).toEqual([
      "pulse-north",
      "pulse-south",
      "pulse-south",
      "pulse-north",
      "pulse-north",
    ])
  })

  it("fails on a diagram the plan lacks and on an engine that names no deployment", async () => {
    await expect(
      seedC7TenantWorld(new TenantEngine(), { ...PLAN, diagrams: { label: "<label/>" } }),
    ).rejects.toThrow("the tenant world has no diagram of dispatch")
    await expect(seedC7TenantWorld(new TenantEngine(false), PLAN)).rejects.toThrow(
      "deploying north/label@1 named no deployment",
    )
  })
})

describe("seedC7TenantWorld with instances", () => {
  it("starts each instance on its version, then waits until each holds a root incident", async () => {
    const engine = new TenantEngine()

    const world = await seedC7TenantWorld(engine, { ...PLAN, instances: WORLD_TENANT_INSTANCES })

    expect(world.instanceIds).toStrictEqual({
      "LBL-N-1": "instance-of-LBL-N-1",
      "LBL-S-1": "instance-of-LBL-S-1",
      "LBL-S-2": "instance-of-LBL-S-2",
    })
    expect(
      engine.sent.map(({ line }) => line).filter((line) => !line.includes("/deployment")),
    ).toStrictEqual([
      "POST /process-definition/definition-of-north%2Flabel%401/start",
      "POST /process-definition/definition-of-south%2Flabel%401/start",
      "POST /process-definition/definition-of-south%2Flabel%402/start",
      "GET /incident?processInstanceId=instance-of-LBL-N-1",
      "GET /incident?processInstanceId=instance-of-LBL-N-1",
      "GET /incident?processInstanceId=instance-of-LBL-S-1",
      "GET /incident?processInstanceId=instance-of-LBL-S-1",
      "GET /incident?processInstanceId=instance-of-LBL-S-2",
      "GET /incident?processInstanceId=instance-of-LBL-S-2",
    ])
  })

  it("starts the instances that wait at a user task after the failing ones, each holding its task", async () => {
    const engine = new TenantEngine()
    const plan = { ...PLAN, instances: WORLD_TENANT_INSTANCES, waiting: WORLD_TENANT_WAITING }

    const world = await seedC7TenantWorld(engine, plan)

    expect(world.instanceIds).toStrictEqual({
      "LBL-N-1": "instance-of-LBL-N-1",
      "LBL-S-1": "instance-of-LBL-S-1",
      "LBL-S-2": "instance-of-LBL-S-2",
      "CLM-N-1": "instance-of-CLM-N-1",
    })
    const lines = engine.sent.map(({ line }) => line)
    expect(lines.slice(-3)).toStrictEqual([
      "GET /incident?processInstanceId=instance-of-LBL-S-2",
      "POST /process-definition/definition-of-north%2Fclaim%401/start",
      "GET /task?processInstanceId=instance-of-CLM-N-1",
    ])
    expect(lines.filter((line) => line.startsWith("GET /incident?"))).not.toContain(
      "GET /incident?processInstanceId=instance-of-CLM-N-1",
    )
  })

  it("fails where an instance that should wait at a user task holds no open task", async () => {
    const plan = { ...PLAN, waiting: WORLD_TENANT_WAITING }

    await expect(seedC7TenantWorld(new TenantEngine(true, false), plan)).rejects.toThrow(
      "CLM-N-1 waits at no task",
    )
  })

  it("starts none and waits for none where the plan names no instance", async () => {
    const world = await seedC7TenantWorld(new TenantEngine(), PLAN)

    expect(world.instanceIds).toStrictEqual({})
  })
})

describe("removeC7Deployments", () => {
  it("deletes each deployment with everything that runs on it", async () => {
    const engine = new TenantEngine()

    await removeC7Deployments(engine, ["d 1", "d2"])

    expect(engine.sent.map(({ line }) => line)).toStrictEqual([
      "DELETE /deployment/d%201?cascade=true",
      "DELETE /deployment/d2?cascade=true",
    ])
  })
})
