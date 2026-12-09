import { describe, expect, it } from "vitest"
import { PLAN_TOKEN, planTokenOf } from "./write-plan.js"

describe("a write's answer as a view reads it", () => {
  it("is a plan with its token where it says planned and carries one", () => {
    expect(planTokenOf({ status: "planned", [PLAN_TOKEN]: "v1.a.b", plan: {} })).toBe("v1.a.b")
  })

  it.each([
    ["any other answer", { success: true }],
    ["a token without the planned status", { [PLAN_TOKEN]: "v1.a.b" }],
    ["the status without a token", { status: "planned", [PLAN_TOKEN]: 7 }],
    ["no object", "planned"],
    ["nothing", null],
  ])("is no plan for %s", (_case, answer) => {
    expect(planTokenOf(answer)).toBeUndefined()
  })
})
