/**
 * Plan-then-confirm (W7 (c) of #842, the confirmation #343 asked for): a registrar write that is
 * destructive by its annotations (`destructiveHint: true`) or bulk (its audit's targets name a
 * list), and of any other write the calls its `plan.when` names (a message to every match), answers
 * a call without `planToken` with its plan and sends nothing: the requests it would send (as its
 * `plan.requests` names them), what it acts on (its audit's targets), the engine it goes to and
 * that engine's environment (`plan.target`, which refuses as the call itself would), and a token
 * (plan-token.ts) bound to the tool, its arguments, that engine and the caller. Only a call that
 * carries the token in `planToken` writes, and its audit line (write-audit.ts) names that call
 * alone: a plan call that answered leaves none, the request log's line of it names the tool, and
 * one its target refused leaves the line `refused` its write would. A token for another plan,
 * engine or caller, an expired, altered or malformed one is refused with a code of its own, and its
 * call's audit line says `refused`, on a call that needs no plan too.
 */
import type { ServerContext, ToolAnnotations } from "@modelcontextprotocol/server"
import { z } from "zod"
import { askToRun, declinedAnswer, elicitsPlan, planAnswer } from "./plan-elicitation.js"
import type { PlanBinding, PlanSigner } from "./plan-token.js"
import { PLAN_TOKEN, PLANNED, type PlanFacts, type PlannedRequest } from "./protocol/write-plan.js"
import { getMcpRequestInfo } from "./request-context.js"
import type { ToolShape } from "./tool-registrar.js"
import { argumentOf, namedTargets, type WriteAudit } from "./write-audit.js"

// What a plan names is the tree both halves share (src/protocol/): a view reads it from the answer.
export type { PlannedRequest } from "./protocol/write-plan.js"

/** Where a write goes: its engine and that engine's environment. */
export interface PlanTarget {
  readonly engine?: string
  readonly environment?: string
}

/** What a write's plan shows besides its targets, and which calls of it plan. */
export interface WritePlan<TClient, TArgs> {
  /**
   * Whether the call with `args` answers its plan first, for a write that is neither destructive
   * nor bulk but whose arguments can widen its reach: every other call of it writes at once. A
   * destructive or bulk write plans every call, whatever this says.
   */
  readonly when?: (args: TArgs) => boolean
  /**
   * What the call reaches, in English, where its targets alone do not say it: how wide a broadcast
   * goes and which arguments narrow it, by their names, never by a value.
   */
  readonly reach?: (args: TArgs) => string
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

/** Whether every call of the write `tool` plans: it is destructive, or bulk. */
function plansEveryCall<TClient, TArgs>(tool: PlannedTool<TClient, TArgs>): boolean {
  const { annotations, audit, inputSchema = {} } = tool
  if (annotations?.destructiveHint === true) return true
  return (audit?.targets ?? []).some((target) => takesList(inputSchema[argumentOf(target)]))
}

/**
 * Whether `tool` answers a plan first: a write (no `readOnlyHint`) whose annotations say
 * `destructiveHint: true`, one whose audit names a list among its targets (a bulk write), or one
 * that names the calls that do (`plan.when`), read from its registration alone. A write that leaves
 * the hint out, which MCP reads as destructive, plans only when bulk or by `plan.when`: a module
 * states it (the engine module's toolsets test holds every write of it to one).
 */
export function needsPlan(tool: PlannedTool<unknown, never>): boolean {
  if (tool.annotations?.readOnlyHint === true) return false
  return plansEveryCall(tool) || tool.plan?.when !== undefined
}

/** Whether the call with `args` of `tool`, one `needsPlan` names, answers its plan first. */
function plansCall<TClient, TArgs>(tool: PlannedTool<TClient, TArgs>, args: TArgs): boolean {
  return plansEveryCall(tool) || tool.plan?.when?.(args) !== false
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

/** What `tool`'s call would do where `target` names: its plan, as its answer and its no name it. */
function factsOf<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  client: TClient,
  args: TArgs,
  target: PlanTarget,
): PlanFacts {
  const reach = tool.plan?.reach?.(args)
  return {
    tool: tool.name,
    ...target,
    targets: namedTargets(tool.audit, args),
    ...(reach === undefined ? {} : { reach }),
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
    `Tool "${tool.name}" answers a plan first (it is destructive or bulk, or has a plan.when), ` +
      "and a plan is no output of its outputSchema: drop the outputSchema.",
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

/** The ways a call of a tool that plans runs, each audited by the registrar. */
interface PlannedWays<TClient, TArgs> {
  /** The write behind its token (`confirmedWrite`). */
  readonly confirmed: Handler<TClient, TArgs>
  /** The plan's step (`planStep`). */
  readonly step: Handler<TClient, TArgs>
  /** The write as it is, for a call that does not plan (`plan.when`). */
  readonly direct: Handler<TClient, TArgs>
}

/**
 * A write behind its plan: a call without a token runs `step`, or `direct` where only other calls
 * of its tool plan; one with a token, or the person's yes to it, runs `confirmed`, whichever call it
 * is, so a token never passes unverified, and their no sends nothing and answers the plan they
 * declined.
 */
export function plannedFirst<TClient, TArgs>(
  tool: PlannedTool<TClient, TArgs>,
  plans: PlanSigner,
  { confirmed, step, direct }: PlannedWays<TClient, TArgs>,
): Handler<TClient, TArgs> {
  plans.tools.add(tool.name)
  return async (client, args, ctx) => {
    const answer = planAnswer(ctx)
    if (answer !== undefined) {
      if (answer.run) return confirmed(client, { ...args, [PLAN_TOKEN]: answer.token }, ctx)
      const target = tool.plan?.target?.(args, client) ?? {}
      return declinedAnswer(factsOf(tool, client, args, target))
    }
    if ((args as Args)[PLAN_TOKEN] !== undefined) return confirmed(client, args, ctx)
    return plansCall(tool, args) ? step(client, args, ctx) : direct(client, args, ctx)
  }
}
