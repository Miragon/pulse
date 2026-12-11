import { WORLD_VARIABLE_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import type { C8SeedAnswer, C8SeedEngine, C8SeedRequest } from "../../src/testing/c8-world.js"
import { C8SeedCalls } from "../../src/testing/seed-calls.js"

class StartingCluster implements C8SeedEngine {
  readonly url = "http://cluster.test/v2"
  readonly bodies: string[] = []

  send(_url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    this.bodies.push(request.body)
    const text = JSON.stringify({ processInstanceKey: "2251799813685001" })
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(text) })
  }

  wait(): Promise<void> {
    return Promise.resolve()
  }

  now(): number {
    return 0
  }
}

describe("the seed of a whole number beyond 2^53 (#919)", () => {
  test("starts the command world's ended instance with it as a JSON number, every digit in the body", async () => {
    const cluster = new StartingCluster()
    const ended = WORLD_VARIABLE_INSTANCES.filter(({ businessKey }) => businessKey === "CMD-ENDED")

    await new C8SeedCalls(cluster).startEach("order-2", ended)

    expect(cluster.bodies).toStrictEqual([
      '{"processDefinitionKey":"order-2","tenantId":"<default>","businessId":"CMD-ENDED",' +
        '"variables":{"route":"express","ledger":9007199254740993}}',
    ])
  })

  test("keeps the plain values as they are and a date as its text", () => {
    expect(
      C8SeedCalls.plainVariables({
        text: "x",
        amount: 42,
        none: null,
        dueAt: { date: "2026-03-15T10:00:00.000Z" },
      }),
    ).toStrictEqual({ text: "x", amount: 42, none: null, dueAt: "2026-03-15T10:00:00.000Z" })
  })
})
