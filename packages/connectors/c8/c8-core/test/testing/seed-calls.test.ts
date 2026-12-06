import { describe, expect, test } from "vitest"
import type { C8SeedAnswer, C8SeedEngine, C8SeedRequest } from "../../src/testing/c8-world.js"
import { C8SeedCalls } from "../../src/testing/seed-calls.js"

const ROOT = "http://cluster.test/v2"
const KEYS = ["2251799813685332", "2251799813685367"]

interface Row {
  readonly jobKey: string
  readonly elementId?: string | null
}

class JobRowsCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly bodies: unknown[] = []
  readonly waits: number[] = []
  private clock = 0

  constructor(private readonly answers: readonly (readonly Row[])[]) {}

  send(url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    expect(`${request.method} ${url}`).toBe(`POST ${ROOT}/jobs/search`)
    this.bodies.push(JSON.parse(request.body))
    const items = this.answers[Math.min(this.bodies.length, this.answers.length) - 1]
    const text = JSON.stringify({ items })
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(text) })
  }

  wait(ms: number): Promise<void> {
    this.waits.push(ms)
    this.clock += ms
    return Promise.resolve()
  }

  now(): number {
    return this.clock
  }
}

describe("C8SeedCalls.untilExportedWithElement", () => {
  test("reads the jobs by their keys until each row names its element", async () => {
    const [first = "", second = ""] = KEYS
    const cluster = new JobRowsCluster([
      [{ jobKey: first, elementId: "Activity_ChargePayment" }],
      [
        { jobKey: first, elementId: "Activity_ChargePayment" },
        { jobKey: second, elementId: null },
      ],
      [{ jobKey: first, elementId: "Activity_ChargePayment" }, { jobKey: second }],
      KEYS.map((jobKey) => ({ jobKey, elementId: "Activity_ChargePayment" })),
    ])

    await new C8SeedCalls(cluster).untilExportedWithElement("the jobs of charge-payment", KEYS)

    expect(cluster.bodies).toStrictEqual(Array(4).fill({ filter: { jobKey: { $in: KEYS } } }))
    expect(cluster.waits).toStrictEqual([250, 250, 250])
  })

  test("gives up on rows that name no element within two minutes, naming the jobs", async () => {
    const cluster = new JobRowsCluster([KEYS.map((jobKey) => ({ jobKey, elementId: "" }))])

    await expect(
      new C8SeedCalls(cluster).untilExportedWithElement("the jobs of render-label", KEYS),
    ).rejects.toThrow(
      new Error(
        "the cluster did not show the jobs of render-label with their element within 120000 ms",
      ),
    )
  })
})
