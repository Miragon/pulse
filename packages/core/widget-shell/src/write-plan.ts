/**
 * Plan-then-confirm (W7 (c) of #842, the confirmation #343 asked for): a registrar write that is
 * destructive by its annotations (`destructiveHint: true`) or bulk (its audit's targets name a list
 * of ids) answers a call without `planToken` with its plan and
 * sends nothing: the requests it would send (as its `plan.requests` names them), the ids it acts on
 * (its audit's targets), the engine it goes to and that engine's environment (`plan.target`, which
 * refuses as the call itself would), and a token (plan-token.ts) bound to the tool, its arguments,
 * that engine and the caller. Only a call that carries the token in `planToken` writes, and its
 * audit line (write-audit.ts) names that call alone: a plan call that answered leaves none, the
 * request log's line of it names the tool, and one its target refused leaves the line `refused`
 * its write would. A token for another plan, engine or caller, an expired, altered or malformed
 * one is refused with a code of its own, and its call's audit line says `refused`.
 */
import type { ServerContext, ToolAnnotations } from "@modelcontextprotocol/server"
import { z } from "zod"
import { askToRun, declinedAnswer, elicitsPlan, planAnswer } from "./plan-elicitation.js"
import type { PlanBinding, PlanSigner } from "./plan-token.js"
import { PLAN_TOKEN, PLANNED, type PlanFacts, type PlannedRequest } from "./protocol/write-plan.js"
import { getMcpRequestInfo } from "./request-context.js"
import type { ToolShape } from "./tool-registrar.js"
import type { WriteAudit } from "./write-audit.js"

// What a plan names is the tree both halves share (src/protocol/): a view reads it from the answer.
export type { PlannedRequest } from "./protocol/write-plan.js"

/** Where a write goes: its engine and that engine's environment. */
export interface PlanTarget {
  readonly engine?: string
  readonly environment?: string
}

/** What a destructive or bulk write's plan shows besides its targets. */
export interface WritePlan<TClient, TArgs> {
  /** The requests it sends, in their order; the plan names none without it. */
  readonly requests?: (args: TArgs, client: TClient) => readonly PlannedRequest[]
  /** Its engine and environment, refusing a call its module would refuse; the module adds it. */
  readonly target?: (args: TArgs, client: TClient) => PlanTarget
  /** The argument that routes it (`engine`): the token binds where it routes, not how it is named. */
  readonly routedBy?: string
}

type Handler<TClient, TArgs> = (
  client: TClient,
  args: TArgs,
  ctx?: ServerContext,
) => Promise<unknown>

/** A registrar tool as the plan step reads it. */
export interface PlannedTool<TClient, TArgs> {
  readonly name: string
  readonly annotations?: ToolAnnotations
  readonly inputSchema?: ToolShape
  readonly outputSchema?: unknown
  readonly audit?: WriteAudit<TArgs>
  readonly plan?: WritePlan<TClient, TArgs>
}

const WRAPPERS = new Set(["optional", "nullable", "default", "readonly", "nonoptional"])

/** Whether `schema` takes a list, under the wrappers that only make it optional or defaulted. */
function takesList(schema: z.ZodType | undefined): boolean {
  let def = schema?._zod.def as { type: string; innerType?: z.ZodType } | undefined
  while (def && WRAPPERS.has(def.type)) {
    def = def.innerType?._zod.def
  }
  return def?.type === "array"
}

/**
 * Whether `tool` answers a plan first: a write (no `readOnlyHint`) whose annotations say
 * `destructiveHint: true`, or one whose audit names a list of ids among its targets (a bulk
 * write), read from its registration alone. A write that leaves the hint out, which MCP reads as
 * destructive, plans only when bulk: a module states it (the engine module's toolsets test holds
 * every write of it to one).
 */
export function needsPlan(tool: PlannedTool<unknown, never>): boolean {
  const { annotations, audit, inputSchema = {} } = tool
  if (annotations?.readOnlyHint === true) return false
  if (annotations?.destructiveHint === true) return true
  return (audit?.targets ?? []).some((name) => takesList(inputSchema[name]))
}

/** The input of a tool that plans: its own and the token, which carries no text of its own. */
export function plannedInput(shape: ToolShape = {}): ToolShape {
  return { ...shape, [PLAN_TOKEN]: z.string().optional() }
}

type Args = Record<string, unknown>

/** `args` without the arguments `names` names. */
function without<TArgs>(args: TArgs, ...names: (string | undefined)[]): TArgs {
  const rest: Args = { ...(args as Args) }
  for (const name of names) if (name !== undefined) delete rest[name]
  return rest as TArgs
}

/** `args` without the token. */
const withoutToken = <TArgs>(args: TArgs): TArgs => without(args, PLAN_TOKEN)

/** What the token of `tool`'s call binds, its target read once. */
function bindingOf<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  args: TArgs,
  target: PlanTarget,
): PlanBinding {
  return {
    tool: tool.name,
    arguments: without(args as Args, PLAN_TOKEN, tool.plan?.routedBy),
    engine: target.engine,
    caller: getMcpRequestInfo()?.authUserId,
  }
}

/** The ids `tool` acts on, by its audit's targets. */
function targetsOf<TArgs>(audit: WriteAudit<TArgs> | undefined, args: TArgs): Args {
  const named = (audit?.targets ?? []).map((name) => [name, (args as Args)[name]] as const)
  return Object.fromEntries(named.filter(([, value]) => value !== undefined))
}

/** What `tool`'s call would do where `target` names: its plan, as its answer and its no name it. */
function factsOf<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  client: TClient,
  args: TArgs,
  target: PlanTarget,
): PlanFacts {
  return {
    tool: tool.name,
    ...target,
    targets: targetsOf(tool.audit, args),
    requests: tool.plan?.requests?.(args, client) ?? [],
  }
}

/** The answer of a call without a token: the plan, nothing sent. */
function planOf<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  plans: PlanSigner,
  client: TClient,
  args: TArgs,
) {
  const target = tool.plan?.target?.(args, client) ?? {}
  const { token, expiresAt } = plans.sign(bindingOf(tool, args, target))
  return {
    status: PLANNED,
    plan: factsOf(tool, client, args, target),
    [PLAN_TOKEN]: token,
    expiresAt: new Date(expiresAt).toISOString(),
  }
}

/** Throws unless `tool` answers a plan as declared: a plan is no output of its schema. */
export function checkPlannedTool(tool: PlannedTool<unknown, never>): void {
  if (tool.outputSchema === undefined) return
  throw new Error(
    `Tool "${tool.name}" answers a plan first (it is destructive or bulk), and a plan is no ` +
      "output of its outputSchema: drop the outputSchema.",
  )
}

/**
 * The write of `tool` behind its token: `handler` runs, without the token, only once `plans`
 * verified that the token confirms this call's tool, arguments, engine and caller.
 */
export function confirmedWrite<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  plans: PlanSigner,
  handler: Handler<TClient, TArgs>,
): Handler<TClient, TArgs> {
  return async (client, args, ctx) => {
    const target = tool.plan?.target?.(args, client) ?? {}
    plans.verify(String((args as Args)[PLAN_TOKEN]), bindingOf(tool, args, target))
    return handler(client, withoutToken(args), ctx)
  }
}

/**
 * The plan step of `tool`, a call without a token: it answers the plan, or asks the person to run
 * it where its client elicits (plan-elicitation.ts), and sends nothing; it refuses as the call
 * itself would (`plan.target`).
 */
export function planStep<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  plans: PlanSigner,
): Handler<TClient, TArgs> {
  return (client, args, ctx) => {
    const plan = planOf(tool, plans, client, args)
    return Promise.resolve(elicitsPlan(ctx) ? askToRun(plan) : plan)
  }
}

/**
 * `write` behind its plan: a call without a token runs `step` (`planStep`, audited by the
 * registrar); one with the token, or the person's yes to it, runs `write`, and their no sends
 * nothing and answers the plan they declined.
 */
export function plannedFirst<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  plans: PlanSigner,
  write: Handler<TClient, TArgs>,
  step: Handler<TClient, TArgs>,
): Handler<TClient, TArgs> {
  plans.tools.add(tool.name)
  return async (client, args, ctx) => {
    const answer = planAnswer(ctx)
    if (answer !== undefined) {
      if (answer.run) return write(client, { ...args, [PLAN_TOKEN]: answer.token }, ctx)
      const target = tool.plan?.target?.(args, client) ?? {}
      return declinedAnswer(factsOf(tool, client, args, target))
    }
    if ((args as Args)[PLAN_TOKEN] !== undefined) return write(client, args, ctx)
    return step(client, args, ctx)
  }
}
