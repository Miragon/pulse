import { describe, expect, it } from "vitest"
import {
  isDeclinedPlan,
  isUnansweredPlan,
  PLAN_TOKEN,
  planFactsOf,
  planTokenOf,
} from "./write-plan.js"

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
  it("is declined where it names the plan the person declined, as the server answers", () => {
    const plan = { tool: "notes_delete_note", targets: { noteId: "n-1" }, requests: [] }
    expect(isDeclinedPlan({ status: "declined", plan })).toBe(true)
  })

  // A write's own answer may say declined (a request it declined): that answer is the write's.
  it.each([
    ["a write's own answer that says declined", { requestId: "r-1", status: "declined" }],
    ["the status alone", { status: "declined" }],
    ["a plan without its tool", { status: "declined", plan: { targets: {} } }],
    ["a plan", { status: "planned", plan: { tool: "notes_delete_note" } }],
    ["any other answer", { success: true }],
    ["no object", "declined"],
    ["nothing", null],
  ])("is no declined plan for %s", (_case, answer) => {
    expect(isDeclinedPlan(answer)).toBe(false)
  })

  it("is unanswered where the client handed back the plan's ask, its token the state", () => {
    expect(isUnansweredPlan({ resultType: "input_required", requestState: "v1.a.b" })).toBe(true)
  })

  it.each([
    ["an ask that carries no plan's state", { resultType: "input_required", inputRequests: {} }],
    ["a complete result", { resultType: "complete" }],
    ["the person's no", { status: "declined" }],
    ["nothing", undefined],
  ])("is no unanswered plan for %s", (_case, answer) => {
    expect(isUnansweredPlan(answer)).toBe(false)
  })
})

describe("what a plan says, as a view reads it", () => {
  const answer = (plan: unknown, expiresAt?: unknown) => ({
    status: "planned",
    [PLAN_TOKEN]: "v1.a.b",
    plan,
    expiresAt,
  })

  it("reads the tool, where it goes, the ids it acts on, its requests and its expiry", () => {
    const plan = {
      tool: "engine_delete_process_instance",
      engine: "prod",
      environment: "production",
      targets: { processInstanceId: "pi-1" },
      reach: "the instance and those it called",
      requests: [{ method: "DELETE", path: "/process-instance/pi-1", query: { skip: "true" } }],
    }
    expect(planFactsOf(answer(plan, "2026-12-10T10:05:00.000Z"))).toEqual({
      facts: plan,
      expiresAt: "2026-12-10T10:05:00.000Z",
    })
  })

  it("leaves out what its server did not write as it should, and an absent member stays absent", () => {
    const plan = {
      tool: 7,
      engine: null,
      targets: ["pi-1"],
      reach: 3,
      requests: [{ method: "DELETE" }, { method: "GET", path: "/x", query: { n: 1 } }, "GET /y"],
    }
    const read = planFactsOf(answer(plan, 1))
    expect(read).toEqual({ facts: { tool: "", targets: {}, requests: [] }, expiresAt: undefined })
    expect(read?.facts).not.toHaveProperty("engine")
    expect(read?.facts).not.toHaveProperty("reach")
  })

  it("is nothing for an answer that is no plan", () => {
    expect(planFactsOf({ success: true })).toBeUndefined()
    expect(planFactsOf({ status: "planned", plan: {} })).toBeUndefined()
  })
})
