import type { ServerContext } from "@modelcontextprotocol/server"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import { createPlanSigner } from "./plan-token.js"
import { runWithMcpRequestInfo } from "./request-context.js"
import { recordingModuleServer } from "./testing/module-server.js"
import { createToolRegistrar } from "./tool-registrar.js"

/**
 * A plan confirmed within its call (W7 (c) of #842): a client that declares form elicitation on a
 * 2026-07-28 request is asked to run the plan, the plan's token as the state it echoes, and its
 * retry with the person's yes writes once; their no, or a state no plan of this server signed,
 * sends nothing.
 */

let log: MockInstance<(line: string) => void>
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** A round of a call as the SDK hands it over: the envelope, and on a retry the answer and state. */
function round(
  retry?: { state: string; run?: boolean },
  elicitation: object | null = { form: {} },
) {
  const responses =
    retry?.run === undefined
      ? {}
      : { confirmPlan: { action: "accept", content: { run: retry.run } } }
  return {
    mcpReq: {
      signal: new AbortController().signal,
      envelope: {
        "io.modelcontextprotocol/clientCapabilities": elicitation === null ? {} : { elicitation },
      },
      inputResponses: responses,
      requestState: () => retry?.state,
    },
  } as unknown as ServerContext
}

function cancel(reach?: () => string) {
  const recording = recordingModuleServer()
  const sent: string[] = []
  createToolRegistrar(
    recording.server,
    {},
    { plans: createPlanSigner() },
  )({
    name: "engine_delete_process_instance",
    description: "",
    inputSchema: { processInstanceId: z.string() },
    annotations: { destructiveHint: true },
    audit: { targets: ["processInstanceId"] },
    plan: {
      requests: (args) => [
        { method: "DELETE", path: `/process-instance/${args.processInstanceId}` },
      ],
      target: () => ({ engine: "prod-a", environment: "prod" }),
      ...(reach ? { reach } : {}),
    },
    handler: (_client, args) => {
      sent.push(args.processInstanceId)
      return Promise.resolve({ success: true })
    },
  })
  const call = (ctx: ServerContext) =>
    runWithMcpRequestInfo({ authUserId: "alice" }, () =>
      recording.tool("engine_delete_process_instance").call({ processInstanceId: "pi-1" }, ctx),
    )
  return { call, sent }
}

interface AskToRun {
  resultType: string
  requestState: string
  inputRequests: { confirmPlan: { method: string; params: { message: string } } }
}

describe("a plan its client asks the person to run", () => {
  it("asks within the call, showing the plan, its token the state the client echoes; nothing sent", async () => {
    const { call, sent } = cancel()
    const asked = (await call(round())) as unknown as AskToRun
    expect(asked.resultType).toBe("input_required")
    expect(asked.requestState).toMatch(/^v1\./)
    expect(asked.inputRequests.confirmPlan.method).toBe("elicitation/create")
    expect(asked.inputRequests.confirmPlan.params.message).toBe(
      "engine_delete_process_instance on prod-a (prod) sends DELETE /process-instance/pi-1 for " +
        'processInstanceId "pi-1". Nothing was sent yet.',
    )
    expect(sent).toEqual([])
    expect(log).not.toHaveBeenCalled()
  })

  it("shows the person how far the call reaches, where its plan says it", async () => {
    const { call } = cancel(() => "every match on the engine")
    const asked = (await call(round())) as unknown as AskToRun
    expect(asked.inputRequests.confirmPlan.params.message).toMatch(
      / for processInstanceId "pi-1"\. It reaches every match on the engine\. Nothing was sent yet\.$/,
    )
  })

  it("writes once on the person's yes, its audit line naming that round", async () => {
    const { call, sent } = cancel()
    const { requestState } = (await call(round())) as unknown as AskToRun
    const done = await call(round({ state: requestState, run: true }))
    expect(done.structuredContent).toEqual({ success: true })
    expect(sent).toEqual(["pi-1"])
    expect(log.mock.calls.map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))).toEqual([
      'write engine_delete_process_instance done ref=N engine=- caller="alice" processInstanceId="pi-1"',
    ])
  })

  it.each([
    ["no", { run: false }],
    ["no answer", {}],
  ])("sends nothing on the person's %s", async (_case, answer) => {
    const { call, sent } = cancel()
    const { requestState } = (await call(round())) as unknown as AskToRun
    const declined = await call(round({ state: requestState, ...answer }))
    // The plan they declined, so a view tells it from a write's own answer that says declined.
    expect(declined.structuredContent).toEqual({
      status: "declined",
      plan: {
        tool: "engine_delete_process_instance",
        engine: "prod-a",
        environment: "prod",
        targets: { processInstanceId: "pi-1" },
        requests: [{ method: "DELETE", path: "/process-instance/pi-1" }],
      },
    })
    expect(sent).toEqual([])
  })

  it("refuses a state no plan of this server signed, as it refuses such a token", async () => {
    const { call, sent } = cancel()
    const result = await call(round({ state: "v1.forged.mac", run: true }))
    expect(result.content[0].text).toMatch(/^\[PLAN_TOKEN_MALFORMED\] /)
    expect(sent).toEqual([])
  })

  it("answers the plan itself to a client that elicits only by URL, or not at all", async () => {
    const { call } = cancel()
    for (const ctx of [round(undefined, { url: {} }), round(undefined, null)]) {
      const answer = await call(ctx)
      expect(answer.structuredContent).toMatchObject({ status: "planned" })
    }
  })
})
