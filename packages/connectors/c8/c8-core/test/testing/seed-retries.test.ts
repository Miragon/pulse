import { WORLD_RETRY_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import {
  C8_WORLD,
  type C8SeedAnswer,
  type C8SeedEngine,
  type C8SeedRequest,
} from "../../src/testing/c8-world.js"
import { C8RetrySeed } from "../../src/testing/seed-retries.js"

const ROOT = "http://cluster.test/v2"
const PLAN = { definitionId: "order-2", instances: WORLD_RETRY_INSTANCES }
const STARTED = ["pi-CMD-RETRY", "pi-CMD-TWICE", "pi-CMD-KEEP"]
const INCIDENTS = "POST /incidents/search"
const JOBS_IN_ACTIVATION_ORDER = [
  "job-of-pi-CMD-KEEP",
  "job-of-pi-CMD-RETRY",
  "job-of-pi-CMD-TWICE",
]

function answer(status: number, body?: unknown): C8SeedAnswer {
  const text = body === undefined ? "" : JSON.stringify(body)
  return { ok: status < 300, status, text: () => Promise.resolve(text) }
}

class RetryCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []
  private clock = 0

  constructor(private readonly exportedAfter = 2) {}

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
      case "POST /process-instances": {
        const { businessId } = JSON.parse(body) as { businessId: string }
        return answer(200, { processInstanceKey: `pi-${businessId}` })
      }
      case "POST /jobs/activation":
        return answer(200, { jobs: this.activatedJobs() })
      case "POST /jobs/search": {
        const { filter } = JSON.parse(body) as { filter: { jobKey: { $in: string[] } } }
        return answer(200, { items: filter.jobKey.$in.map(() => ({ elementId: "Charge" })) })
      }
      case INCIDENTS:
        return answer(200, { items: this.polled(INCIDENTS) > this.exportedAfter ? STARTED : [] })
      default:
        return answer(204)
    }
  }

  private activatedJobs() {
    const keys =
      this.polled("POST /jobs/activation") === 1
        ? ["pi-ORD-1001", "pi-CMD-KEEP"]
        : ["pi-CMD-RETRY", "pi-CMD-TWICE"]
    return keys.map((key) => ({ jobKey: `job-of-${key}`, processInstanceKey: key }))
  }

  private polled(line: string): number {
    return this.sent.filter((sent) => sent.line === line).length
  }
}

describe("the seed of the command world's retry part", () => {
  test("starts each instance on its version and fails its job out of retries, once exported", async () => {
    const cluster = new RetryCluster()

    const world = await C8RetrySeed.seed(cluster, PLAN)

    expect(world).toStrictEqual({
      instanceIds: {
        "CMD-RETRY": "pi-CMD-RETRY",
        "CMD-TWICE": "pi-CMD-TWICE",
        "CMD-KEEP": "pi-CMD-KEEP",
      },
    })
    expect(cluster.bodiesOf("POST /process-instances")).toStrictEqual(
      WORLD_RETRY_INSTANCES.map(({ businessKey }) => ({
        processDefinitionKey: "order-2",
        tenantId: "<default>",
        businessId: businessKey,
        variables: { route: "charge", amount: 42 },
      })),
    )
    expect(cluster.bodiesOf("POST /jobs/activation")[0]).toStrictEqual({
      type: "charge-payment",
      worker: "pulse-seed",
      timeout: 60_000,
      maxJobsToActivate: 3,
      tenantIds: ["<default>"],
    })
    expect(cluster.lines.filter((line) => line.endsWith("/failure"))).toStrictEqual(
      JOBS_IN_ACTIVATION_ORDER.map((job) => `POST /jobs/${job}/failure`),
    )
    expect(cluster.bodiesOf("POST /jobs/job-of-pi-CMD-KEEP/failure")).toStrictEqual([
      { retries: 0, errorMessage: C8_WORLD.workerError },
    ])
  })

  test("fails a job only once its row is exported, and waits for every incident", async () => {
    const cluster = new RetryCluster()

    await C8RetrySeed.seed(cluster, PLAN)

    const lines = cluster.lines
    expect(lines.indexOf("POST /jobs/search")).toBeLessThan(
      lines.indexOf("POST /jobs/job-of-pi-CMD-KEEP/failure"),
    )
    expect(cluster.bodiesOf("POST /jobs/search")).toStrictEqual([
      { filter: { jobKey: { $in: JOBS_IN_ACTIVATION_ORDER } } },
    ])
    expect(cluster.bodiesOf(INCIDENTS)).toHaveLength(3)
    expect(cluster.bodiesOf(INCIDENTS)[0]).toStrictEqual({
      filter: { processInstanceKey: { $in: STARTED }, state: "ACTIVE" },
    })
    expect(lines.at(-1)).toBe(INCIDENTS)
  })

  test("gives up when the incidents never show", async () => {
    await expect(C8RetrySeed.seed(new RetryCluster(Infinity), PLAN)).rejects.toThrow(
      `the cluster did not show an open incident of each retried instance within ${String(C8_WORLD.settledWithinMs)} ms`,
    )
  })
})
