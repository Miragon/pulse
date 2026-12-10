import { WORLD_CANCEL_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import type { C8SeedAnswer, C8SeedEngine, C8SeedRequest } from "../../src/testing/c8-world.js"
import { C8CancelSeed } from "../../src/testing/seed-cancels.js"

const ROOT = "http://cluster.test/v2"
const PLAN = {
  definitionIds: {
    "label@1": "label-1",
    "order@1": "order-1",
    "order@2": "order-2",
    "dispatch@1": "dispatch-1",
  },
  instances: WORLD_CANCEL_INSTANCES,
}
const SEARCH = "POST /process-instances/search"

interface Search {
  readonly filter: {
    readonly processInstanceKey?: { readonly $in: readonly string[] }
    readonly parentProcessInstanceKey?: { readonly $in: readonly string[] }
  }
}

class CancelCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly lines: string[] = []
  readonly bodies: unknown[] = []
  private clock = 0

  constructor(private readonly settledAt = 3) {}

  send(url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    const line = `${request.method} ${url.slice(ROOT.length)}`
    this.lines.push(line)
    const body = JSON.parse(request.body || "{}") as Record<string, unknown>
    this.bodies.push(body)
    return Promise.resolve(this.answer(line, body))
  }

  wait(ms: number): Promise<void> {
    this.clock += ms
    return Promise.resolve()
  }

  now(): number {
    return this.clock
  }

  private answer(line: string, body: Record<string, unknown>): C8SeedAnswer {
    const json = (value: unknown, status = 200) => ({
      ok: true,
      status,
      text: () => Promise.resolve(value === undefined ? "" : JSON.stringify(value)),
    })
    if (line === "POST /process-instances")
      return json({ processInstanceKey: `pi-${String(body.businessId)}` })
    if (line === "POST /jobs/activation") {
      return json({ jobs: [{ jobKey: "job-cancel", processInstanceKey: "pi-CMD-CANCEL" }] })
    }
    if (line === "POST /jobs/search")
      return json({ items: [{ elementId: "Activity_ChargePayment" }] })
    if (line === "POST /jobs/job-cancel/failure") return json(undefined, 204)
    if (line === "POST /incidents/search") return json({ items: [{}] })
    return json({ items: this.shown(body as unknown as Search) })
  }

  private shown({ filter }: Search) {
    const settled = this.lines.filter((line) => line === SEARCH).length >= this.settledAt
    if (filter.parentProcessInstanceKey !== undefined) {
      const callers = settled ? filter.parentProcessInstanceKey.$in : []
      return callers.map((caller) => ({
        processInstanceKey: `label-of-${caller}`,
        state: "ACTIVE",
        parentProcessInstanceKey: caller,
      }))
    }
    const states: Record<string, string> = {
      "pi-CMD-CANCEL": "ACTIVE",
      "pi-CMD-CALLER": "ACTIVE",
      "pi-CMD-DONE": settled ? "COMPLETED" : "ACTIVE",
      "pi-CMD-CHAIN": "ACTIVE",
    }
    return (filter.processInstanceKey?.$in ?? []).map((key) => ({
      processInstanceKey: key,
      state: states[key],
    }))
  }
}

describe("the seed of the cancel world", () => {
  test("starts each instance on its own version, fails the one on the charge route, until the search shows the world", async () => {
    const cluster = new CancelCluster()

    const world = await C8CancelSeed.seed(cluster, PLAN)

    expect(world).toStrictEqual({
      instanceIds: {
        "CMD-CANCEL": "pi-CMD-CANCEL",
        "CMD-CALLER": "pi-CMD-CALLER",
        "CMD-DONE": "pi-CMD-DONE",
        "CMD-CHAIN": "pi-CMD-CHAIN",
      },
    })
    const started = cluster.bodies.filter(
      (_body, at) => cluster.lines[at] === "POST /process-instances",
    )
    expect(started).toMatchObject([
      { processDefinitionKey: "order-2", businessId: "CMD-CANCEL", variables: { route: "charge" } },
      { processDefinitionKey: "dispatch-1", businessId: "CMD-CALLER" },
      { processDefinitionKey: "order-2", businessId: "CMD-DONE", variables: { route: "express" } },
      { processDefinitionKey: "dispatch-1", businessId: "CMD-CHAIN" },
    ])
    const callers = cluster.bodies.filter(
      (body, at) =>
        cluster.lines[at] === SEARCH &&
        (body as Search).filter.parentProcessInstanceKey !== undefined,
    )
    expect(callers.at(-1)).toMatchObject({
      filter: { parentProcessInstanceKey: { $in: ["pi-CMD-CALLER", "pi-CMD-CHAIN"] } },
    })
    expect(cluster.lines).toContain("POST /jobs/job-cancel/failure")
    expect(cluster.lines.filter((line) => line === SEARCH)).toHaveLength(4)
  })

  test("fails once the search shows no called instance within the time the world settles in", async () => {
    await expect(
      C8CancelSeed.seed(new CancelCluster(Number.POSITIVE_INFINITY), PLAN),
    ).rejects.toThrow(
      "the cluster did not show each instance of the cancel world as it waits or ended",
    )
  })
})
