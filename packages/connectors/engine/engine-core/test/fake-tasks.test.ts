import { describe, expect, test } from "vitest"
import { FakeEngine, FakeWorld } from "../src/testing/index.js"

describe("the fake's open tasks", () => {
  test("are assigned to demo, as each dialect's world assigns the review and the claim", async () => {
    const { state, tenantWorld } = FakeWorld.seedWithTenants()
    const engine = new FakeEngine(state)

    const { items } = await engine.searchOpenTasks({}, { limit: 100 })

    const claim = items.filter((task) => task.instanceId === tenantWorld.instanceIds["CLM-N-1"])
    expect(claim).toHaveLength(1)
    expect(items.map((task) => task.assignee)).toEqual(items.map(() => "demo"))
  })
})
