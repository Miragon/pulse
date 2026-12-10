/**
 * A plan confirmed within its call (W7 (c) of #842), where the client asks the person itself: MCP's
 * multi-round-trip `input_required` (protocol 2026-07-28). A client that declares form elicitation
 * in its request's envelope gets, for the plan's call, an elicitation that shows the plan and asks
 * to run it, the plan's token the request state it echoes; its retry carries the person's answer,
 * and an accepted one writes with that token, verified as any other (write-plan.ts). Nothing is held
 * between the rounds. The 2025 form, a request from the server to the client (`elicitInput`), cannot
 * serve here: every request builds a server of its own, so none waits for the client's answer, and
 * the SDK refuses it on a 2026-07-28 request.
 */
import {
  acceptedContent,
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  type ServerContext,
} from "@modelcontextprotocol/server"
import { DECLINED } from "./protocol/write-plan.js"
import type { PlannedRequest, PlanTarget } from "./write-plan.js"

/** The key of the elicitation in the round's input requests and responses. */
const CONFIRM = "confirmPlan"

/** The one field the person answers. */
const RUN = "run"

/** What the person declined: nothing was sent. */
export const DECLINED_ANSWER = { status: DECLINED } as const

/** A plan as its elicitation words it. */
interface ShownPlan {
  readonly plan: PlanTarget & {
    readonly tool: string
    readonly targets: Readonly<Record<string, unknown>>
    readonly requests: readonly PlannedRequest[]
  }
  readonly planToken: string
}

interface ElicitationCapability {
  readonly form?: object
  readonly url?: object
}

/** Whether the call's client takes a form elicitation within the call (a 2026-07-28 request). */
export function elicitsPlan(ctx?: ServerContext): boolean {
  const envelope = ctx?.mcpReq.envelope as
    Record<string, { elicitation?: ElicitationCapability } | undefined> | undefined
  const elicitation = envelope?.[CLIENT_CAPABILITIES_META_KEY]?.elicitation
  return (
    elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined)
  )
}

/** The person's answer a retried call carries: the plan's token, and whether they ran it. */
export function planAnswer(ctx?: ServerContext): { token: string; run: boolean } | undefined {
  const state: unknown = ctx?.mcpReq.requestState?.()
  if (typeof state !== "string") return undefined
  return { token: state, run: acceptedContent(ctx?.mcpReq.inputResponses, CONFIRM)?.[RUN] === true }
}

/** The plan in one sentence: the tool, where it goes, what it sends and on what. */
function wordsOf({ plan }: ShownPlan): string {
  const where =
    plan.environment === undefined ? plan.engine : `${plan.engine} (${plan.environment})`
  const sends = plan.requests.map(({ method, path }) => `${method} ${path}`).join(", ")
  const ids = Object.entries(plan.targets).map(
    ([name, value]) => `${name} ${JSON.stringify(value)}`,
  )
  return (
    `${plan.tool}${where === undefined ? "" : ` on ${where}`}` +
    `${sends === "" ? "" : ` sends ${sends}`}${ids.length === 0 ? "" : ` for ${ids.join(", ")}`}. ` +
    "Nothing was sent yet."
  )
}

/** The elicitation that shows `shown` and asks to run it, its token the state the retry echoes. */
export function askToRun(shown: ShownPlan) {
  return inputRequired({
    inputRequests: {
      [CONFIRM]: inputRequired.elicit({
        message: wordsOf(shown),
        requestedSchema: {
          type: "object",
          properties: { [RUN]: { type: "boolean", title: "Run this plan" } },
          required: [RUN],
        },
      }),
    },
    requestState: shown.planToken,
  })
}
