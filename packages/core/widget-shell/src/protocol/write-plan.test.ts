import { describe, expect, it } from "vitest"
import { isDeclinedPlan, isUnansweredPlan, PLAN_TOKEN, planTokenOf } from "./write-plan.js"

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

describe("an answer that sent nothing where the client asked the person", () => {
  it("is declined where it says so, and no other answer is", () => {
    expect(isDeclinedPlan({ status: "declined" })).toBe(true)
    expect(
      [{ status: "planned" }, { success: true }, "declined", null].map(isDeclinedPlan),
    ).toEqual([false, false, false, false])
  })

  it("is unanswered where the client handed back MCP's input_required, and no other answer is", () => {
    expect(isUnansweredPlan({ resultType: "input_required", requestState: "v1.a.b" })).toBe(true)
    expect(
      [{ resultType: "complete" }, { status: "declined" }, undefined].map(isUnansweredPlan),
    ).toEqual([false, false, false])
  })
})
