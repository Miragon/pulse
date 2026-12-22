/**
 * What both halves know of a write's plan (W7 (c) of #842): a destructive or bulk write, or a call
 * its tool's `plan.when` names, answers first with a plan and a token (the server's write-plan.ts),
 * and writes only on a second call that carries the token back in the one argument of that name on
 * every such tool. A view's write that a person confirmed in its dialog runs the second call
 * itself: a widget's `useConfirmedWrite` shows the plan in that dialog first, the engine module's
 * `useEngineAction` asks before the plan's call. Where the call's client elicits, the person is
 * asked within the call (plan-elicitation.ts): their no answers `declined` with the plan they
 * declined, and an ask the client hands back as it came is MCP's `input_required` with the plan's
 * token as its state; neither sent anything. A view reads them only in those shapes, so a write's
 * own answer that says `declined` stays the write's.
 */

/** The argument that carries a plan's token back to its write, on every tool that plans. */
export const PLAN_TOKEN = "planToken"

/** The status of an answer that is a plan: nothing was sent. */
export const PLANNED = "planned"

/** The status of the person's no to a plan their client asked them to run: nothing was sent. */
export const DECLINED = "declined"

/** One request a write would send, relative to its engine's API root. */
export interface PlannedRequest {
  readonly method: string
  readonly path: string
  readonly query?: Readonly<Record<string, string>>
}

/**
 * What a plan says its write does, the `plan` of its answer: the tool, the engine it goes to and
 * that engine's environment (where its module names them), what it acts on (its audit's
 * targets), how far it reaches where that is not its targets alone, and the requests it sends.
 */
export interface PlanFacts {
  readonly tool: string
  readonly engine?: string
  readonly environment?: string
  readonly targets: Readonly<Record<string, unknown>>
  /** What the call reaches, in English ("every match on the engine"); no argument's value. */
  readonly reach?: string
  readonly requests: readonly PlannedRequest[]
}

/**
 * What the plan `answer` says, read as its server wrote it (members of another type left out),
 * and when its token expires; undefined for any other answer.
 */
export function planFactsOf(
  answer: unknown,
): { facts: PlanFacts; expiresAt: string | undefined } | undefined {
  if (planTokenOf(answer) === undefined) return undefined
  const { plan, expiresAt } = answer as { plan?: unknown; expiresAt?: unknown }
  const { tool, engine, environment, targets, reach, requests } = isRecord(plan) ? plan : {}
  const facts: PlanFacts = {
    tool: textOf(tool) ?? "",
    ...(typeof engine === "string" ? { engine } : {}),
    ...(typeof environment === "string" ? { environment } : {}),
    targets: isRecord(targets) ? targets : {},
    ...(typeof reach === "string" ? { reach } : {}),
    requests: Array.isArray(requests) ? requests.filter(isPlannedRequest) : [],
  }
  return { facts, expiresAt: textOf(expiresAt) }
}

const textOf = (value: unknown) => (typeof value === "string" ? value : undefined)

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function isPlannedRequest(value: unknown): value is PlannedRequest {
  if (!isRecord(value)) return false
  const { method, path, query } = value
  return (
    typeof method === "string" &&
    typeof path === "string" &&
    (query === undefined ||
      (isRecord(query) && Object.values(query).every((v) => typeof v === "string")))
  )
}

/** The token of the plan `answer` is, or undefined for any other answer. */
export function planTokenOf(answer: unknown): string | undefined {
  if (typeof answer !== "object" || answer === null) return undefined
  const { status, planToken } = answer as { status?: unknown; planToken?: unknown }
  return status === PLANNED && typeof planToken === "string" ? planToken : undefined
}

/**
 * Whether `answer` is the person's no to a plan their client asked them to run: `declined` with
 * the plan they declined, as the server answers it, never a write's own answer that says so.
 */
export function isDeclinedPlan(answer: unknown): boolean {
  if (!isRecord(answer) || answer.status !== DECLINED) return false
  const { plan } = answer
  return isRecord(plan) && typeof plan.tool === "string"
}

/**
 * Whether `answer` is a plan's ask its client handed back unanswered: MCP's `input_required` with
 * a string request state (the server's is the plan's token).
 */
export function isUnansweredPlan(answer: unknown): boolean {
  if (!isRecord(answer)) return false
  return answer.resultType === "input_required" && typeof answer.requestState === "string"
}
