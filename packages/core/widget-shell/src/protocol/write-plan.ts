/**
 * What both halves know of a write's plan (W7 (c) of #842): a destructive or bulk write answers
 * its first call with a plan and a token (the server's write-plan.ts), and writes only on a second
 * call that carries the token back in the one argument of that name on every such tool. A view's
 * write that a person confirmed in its dialog runs the second call itself (the engine module's
 * `useEngineAction`). Where the call's client elicits, the person is asked within the call
 * (plan-elicitation.ts): their no answers `declined`, and an ask the client hands back as it came
 * is MCP's `input_required`; neither sent anything.
 */

/** The argument that carries a plan's token back to its write, on every tool that plans. */
export const PLAN_TOKEN = "planToken"

/** The status of an answer that is a plan: nothing was sent. */
export const PLANNED = "planned"

/** The status of the person's no to a plan their client asked them to run: nothing was sent. */
export const DECLINED = "declined"

/** The token of the plan `answer` is, or undefined for any other answer. */
export function planTokenOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined
  const { status, planToken } = answer as { status?: unknown; planToken?: unknown }
  return status === PLANNED && typeof planToken === "string" ? planToken : undefined
}

/** Whether `answer` is the person's no to a plan their client asked them to run. */
export const isDeclinedPlan = (answer: unknown): boolean =>
  (answer as { status?: unknown } | null)?.status === DECLINED

/** Whether `answer` is a plan's ask its client handed back unanswered (`input_required`). */
export const isUnansweredPlan = (answer: unknown): boolean =>
  (answer as { resultType?: unknown } | null)?.resultType === "input_required"
