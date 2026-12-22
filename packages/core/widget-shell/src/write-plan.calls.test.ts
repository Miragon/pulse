import type { ServerContext } from "@modelcontextprotocol/server"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import { createPlanSigner } from "./plan-token.js"
import { runWithMcpRequestInfo } from "./request-context.js"
import { recordingModuleServer } from "./testing/module-server.js"
import { createToolRegistrar } from "./tool-registrar.js"
import { needsPlan } from "./write-plan.js"

/**
 * A write whose reach its arguments decide (`plan.when`): only the calls it names answer their plan
 * first, every other writes at once, and a token confirms nothing but the call it was signed for,
 * so none turns a planned call into another, nor another into a planned one.
 */

let log: MockInstance<(line: string) => void>
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

const stableLines = () =>
  log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))

const shape = { messageName: z.string(), all: z.boolean().optional() }
type Args = z.infer<z.ZodObject<typeof shape>>

/** A message the house way, with `annotations`: to one match at once, to all behind a plan. */
function correlate(annotations: object = { destructiveHint: false }) {
  const recording = recordingModuleServer()
  const plans = createPlanSigner()
  const sent: Args[] = []
  createToolRegistrar(
    recording.server,
    {},
    { plans },
  )({
    name: "engine_correlate_message",
    description: "",
    inputSchema: shape,
    annotations,
    audit: { targets: ["messageName", "all"] },
    plan: { when: (args) => args.all === true },
    handler: (_client, args) => {
      sent.push(args)
      return Promise.resolve({ success: true })
    },
  })
  const tool = recording.tool("engine_correlate_message")
  const call = (args: Record<string, unknown>, ctx?: ServerContext) =>
    runWithMcpRequestInfo({ authUserId: "alice" }, () => tool.call(args, ctx))
  const planTokenOf = async (args: Args) =>
    (await call(args)).structuredContent?.planToken as string
  return { call, planTokenOf, sent, plans, input: tool.config.inputSchema as z.ZodType }
}

const PAID = { messageName: "Paid" }

describe("a write that plans only the calls its plan.when names", () => {
  it("counts as one that plans: it takes planToken, and the boot's signer knows it", () => {
    const { input, plans } = correlate()
    expect(input.safeParse({ ...PAID, planToken: "t" }).success).toBe(true)
    expect([...plans.tools]).toEqual(["engine_correlate_message"])
    const tool = { name: "t", plan: { when: () => true } }
    expect(needsPlan({ ...tool, annotations: { destructiveHint: false } })).toBe(true)
    expect(needsPlan({ ...tool, annotations: { readOnlyHint: true } })).toBe(false)
  })

  it("writes at once where when says no, with one audit line", async () => {
    const { call, sent } = correlate()
    expect((await call(PAID)).structuredContent).toEqual({ success: true })
    expect((await call({ ...PAID, all: false })).structuredContent).toEqual({ success: true })
    expect(sent).toEqual([PAID, { ...PAID, all: false }])
    const line =
      'write engine_correlate_message done ref=N engine=- caller="alice" messageName="Paid"'
    expect(stableLines()).toEqual([line, line])
  })

  it("answers the plan first where when says yes, and writes only with its token", async () => {
    const { call, sent } = correlate()
    const plan = (await call({ ...PAID, all: true })).structuredContent
    expect(plan).toMatchObject({
      status: "planned",
      plan: { targets: { messageName: "Paid", all: true } },
    })
    expect([sent, stableLines()]).toEqual([[], []])
    await call({ ...PAID, all: true, planToken: plan?.planToken })
    expect(sent).toEqual([{ ...PAID, all: true }])
    expect(stableLines()).toEqual([
      'write engine_correlate_message done ref=N engine=- caller="alice" messageName="Paid" all=true',
    ])
  })

  it.each([
    ["a call that does not plan", PAID],
    ["another call that plans", { messageName: "Cancelled", all: true }],
  ])("confirms nothing else with that token: %s is refused, sending nothing", async (_c, args) => {
    const { call, planTokenOf, sent } = correlate()
    const planToken = await planTokenOf({ ...PAID, all: true })
    const refused = await call({ ...args, planToken })
    expect(refused.content[0].text).toMatch(/^\[PLAN_TOKEN_OTHER_PLAN\] /)
    expect(sent).toEqual([])
    expect(stableLines()).toEqual([
      expect.stringMatching(/^write engine_correlate_message refused ref=N /),
    ])
  })

  it("refuses a made-up token on a call that does not plan too", async () => {
    const { call, sent } = correlate()
    const refused = await call({ ...PAID, planToken: "yes" })
    expect(refused.content[0].text).toMatch(/^\[PLAN_TOKEN_MALFORMED\] /)
    expect(sent).toEqual([])
  })

  it("plans every call of a destructive write whatever when says", async () => {
    const { call, sent } = correlate({ destructiveHint: true })
    expect((await call(PAID)).structuredContent).toMatchObject({ status: "planned" })
    expect(sent).toEqual([])
  })
})

describe("a write that plans only some calls, where its client asks the person", () => {
  /** A 2026-07-28 round of a client that elicits: its first, or its retry with the person's yes. */
  const round = (state?: string) =>
    ({
      mcpReq: {
        envelope: {
          "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } },
        },
        inputResponses: { confirmPlan: { action: "accept", content: { run: true } } },
        requestState: () => state,
      },
    }) as unknown as ServerContext

  it("asks for a call that plans, naming the reach, and writes a call that does not", async () => {
    const { call, sent } = correlate()
    expect((await call(PAID, round())).structuredContent).toEqual({ success: true })
    const asked = (await call({ ...PAID, all: true }, round())) as unknown as {
      requestState: string
      inputRequests: { confirmPlan: { params: { message: string } } }
    }
    expect(asked.inputRequests.confirmPlan.params.message).toBe(
      'engine_correlate_message for messageName "Paid", all true. Nothing was sent yet.',
    )
    expect(sent).toEqual([PAID])
    await call({ ...PAID, all: true }, round(asked.requestState))
    expect(sent).toEqual([PAID, { ...PAID, all: true }])
  })

  it("refuses the person's yes to one call on another, as it refuses the token", async () => {
    const { call, planTokenOf, sent } = correlate()
    const state = await planTokenOf({ ...PAID, all: true })
    const refused = await call(PAID, round(state))
    expect(refused.content[0].text).toMatch(/^\[PLAN_TOKEN_OTHER_PLAN\] /)
    expect(sent).toEqual([])
  })
})
