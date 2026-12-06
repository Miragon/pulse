import { readFileSync } from "node:fs"
import { WORLD_JOB, WORLD_JOB_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import {
  C8_WORLD,
  type C8SeedAnswer,
  type C8SeedEngine,
  type C8SeedRequest,
} from "../../src/testing/c8-world.js"
import { C8JobSeed } from "../../src/testing/seed-jobs.js"

const ROOT = "http://cluster.test/v2"
const PLAN = {
  process: WORLD_JOB.process,
  diagram: "<invoice/>",
  instances: WORLD_JOB_INSTANCES,
  retriesLeft: WORLD_JOB.retriesLeft,
}
const JOBS = "POST /jobs/search"
const SETTLED_ROWS: Readonly<Record<string, object>> = {
  "pi-JOB-RETRIES-LEFT": { state: "FAILED", retries: WORLD_JOB.retriesLeft },
  "pi-JOB-COMPLETED": { state: "COMPLETED", retries: 3 },
  "pi-JOB-CANCELED": { state: "CANCELED", retries: 0 },
}

interface JobsFilter {
  readonly processInstanceKey?: string
  readonly jobKey?: { readonly $in: readonly string[] }
}

function answer(status: number, body?: unknown): C8SeedAnswer {
  const text = body === undefined ? "" : JSON.stringify(body)
  return { ok: status < 300, status, text: () => Promise.resolve(text) }
}

class JobCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []
  private clock = 0
  private activations = 0

  get lines(): string[] {
    return this.sent.map(({ line }) => line)
  }

  bodiesOf(line: string): unknown[] {
    return this.sent
      .filter((sent) => sent.line === line)
      .map(({ body }) => JSON.parse(body) as unknown)
  }

  send(url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    const line = `${request.method} ${url.slice(ROOT.length)}`
    this.sent.push({ line, body: request.body })
    return Promise.resolve(this.answerTo(line, request.body))
  }

  wait(ms: number): Promise<void> {
    this.clock += ms
    return Promise.resolve()
  }

  now(): number {
    return this.clock
  }

  private answerTo(line: string, body: string): C8SeedAnswer {
    switch (line) {
      case "POST /deployments":
        return answer(200, { deployments: [{ processDefinition: { processDefinitionKey: "k" } }] })
      case "POST /process-instances": {
        const { businessId } = JSON.parse(body) as { businessId: string }
        return answer(200, { processInstanceKey: `pi-${businessId}` })
      }
      case "POST /jobs/activation":
        return answer(200, { jobs: this.activatedJobs() })
      case JOBS:
        return this.rowsOf(body)
      case "POST /process-definitions/search":
        return answer(200, { items: this.polled(JOBS) > 3 ? [{}] : [] })
      default:
        return answer(204)
    }
  }

  private activatedJobs() {
    this.activations += 1
    const keys = this.activations === 1 ? ["pi-JOB-RETRIES-LEFT"] : Object.keys(SETTLED_ROWS)
    return keys.map((key) => ({ jobKey: `job-of-${key}`, processInstanceKey: key }))
  }

  private rowsOf(body: string): C8SeedAnswer {
    const { filter } = JSON.parse(body) as { filter: JobsFilter }
    if (filter.jobKey !== undefined) {
      const elementId = this.readByKeyBefore() ? WORLD_JOB.elementId : null
      return answer(200, { items: filter.jobKey.$in.map((jobKey) => ({ jobKey, elementId })) })
    }
    const settled = SETTLED_ROWS[filter.processInstanceKey ?? ""]
    return answer(200, { items: this.polled(JOBS) > 3 ? [settled] : [{ state: "CREATED" }] })
  }

  private readByKeyBefore(): boolean {
    return this.sent.filter(({ body }) => body.includes('"jobKey"')).length > 1
  }

  private polled(line: string): number {
    return this.sent.filter((sent) => sent.line === line).length
  }
}

describe("the job world's seed", () => {
  test("deploys its version, starts an instance per outcome and brings each job to it", async () => {
    const cluster = new JobCluster()

    const world = await C8JobSeed.seed(cluster, PLAN)

    expect(world).toStrictEqual({
      definitionId: "k",
      instanceIds: {
        "JOB-RETRIES-LEFT": "pi-JOB-RETRIES-LEFT",
        "JOB-COMPLETED": "pi-JOB-COMPLETED",
        "JOB-CANCELED": "pi-JOB-CANCELED",
      },
    })
    expect(cluster.bodiesOf("POST /process-instances")).toStrictEqual(
      WORLD_JOB_INSTANCES.map(({ businessKey, outcome }) => ({
        processDefinitionKey: "k",
        tenantId: "<default>",
        businessId: businessKey,
        variables: { outcome },
      })),
    )
    expect(cluster.bodiesOf("POST /jobs/activation")[0]).toMatchObject({
      type: "send-invoice",
      maxJobsToActivate: 3,
      tenantIds: ["<default>"],
    })
    expect(
      cluster.lines.filter((line) => line.includes("/job-of-") || line.includes("/pi-")),
    ).toStrictEqual([
      "POST /jobs/job-of-pi-JOB-RETRIES-LEFT/failure",
      "POST /jobs/job-of-pi-JOB-COMPLETED/completion",
      "POST /jobs/job-of-pi-JOB-CANCELED/failure",
      "POST /process-instances/pi-JOB-CANCELED/cancellation",
    ])
    expect(cluster.bodiesOf("POST /jobs/job-of-pi-JOB-RETRIES-LEFT/failure")).toMatchObject([
      { retries: 2, retryBackOff: 3_600_000 },
    ])
    expect(cluster.bodiesOf("POST /jobs/job-of-pi-JOB-CANCELED/failure")).toMatchObject([
      { retries: 0 },
    ])
  })

  test("settles the jobs only once the secondary storage shows each row with its element", async () => {
    const cluster = new JobCluster()

    await C8JobSeed.seed(cluster, PLAN)

    const byKey = cluster.sent.flatMap(({ line, body }, index) =>
      line === JOBS && body.includes('"jobKey"') ? [index] : [],
    )
    const first = cluster.lines.findIndex((line) => line.includes("/job-of-"))
    expect(byKey).toHaveLength(2)
    expect(cluster.bodiesOf(JOBS)[0]).toStrictEqual({
      filter: { jobKey: { $in: Object.keys(SETTLED_ROWS).map((key) => `job-of-${key}`) } },
    })
    expect(byKey.every((index) => index < first)).toBe(true)
  })

  test("waits until every job reads as settled and the version as exported", async () => {
    const cluster = new JobCluster()

    await C8JobSeed.seed(cluster, PLAN)

    expect(cluster.lines.filter((line) => line === JOBS).length).toBeGreaterThan(3)
    expect(cluster.lines.at(-1)).toBe("POST /process-definitions/search")
  })

  test("fails once a job keeps the wrong retries, naming the job world", async () => {
    const cluster = new JobCluster()

    await expect(
      C8JobSeed.seed(cluster, { ...PLAN, retriesLeft: WORLD_JOB.retriesLeft + 1 }),
    ).rejects.toThrow("the cluster did not show the job world in its secondary storage")
  })
})

describe("the job world's diagram", () => {
  test("holds the job world's process, its element and the job type the seed activates", () => {
    const diagram = readFileSync(new URL("../../world/invoice.bpmn", import.meta.url), "utf8")

    expect(diagram).toContain(`<bpmn:process id="${WORLD_JOB.process}"`)
    expect(diagram).toContain(`id="${WORLD_JOB.elementId}"`)
    expect(diagram).toContain(`<zeebe:taskDefinition type="${C8_WORLD.invoiceJobType}"`)
  })
})
