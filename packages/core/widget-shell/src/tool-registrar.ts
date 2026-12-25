import {
  isInputRequiredResult,
  type ServerContext,
  type ToolAnnotations,
} from "@modelcontextprotocol/server"
import type { z } from "zod"
import type { ModuleServer } from "./module-server.js"
import { createPlanSigner, type PlanSigner } from "./plan-token.js"
import { withToolErrors } from "./tool-errors.js"
import { forViews, strictToolInput } from "./widget-tool-bindings.js"
import { type WriteAudit, withPlanAudit, withWriteAudit } from "./write-audit.js"
import {
  checkPlannedTool,
  confirmedWrite,
  needsPlan,
  plannedFirst,
  plannedInput,
  planStep,
  type WritePlan,
} from "./write-plan.js"

/**
 * The input shape a registrar tool takes, the constraint of `ToolConfig`, `ToolArgs` and
 * `ToolRegistrar`: a generic of a module's own over them takes `TShape extends ToolShape`. Zod's
 * own `z.ZodRawShape` holds zod's core types and does not fit it.
 */
export type ToolShape = Record<string, z.ZodType>

/** The validated args a handler receives, inferred from its input shape. */
export type ToolArgs<TShape extends ToolShape = ToolShape> = z.infer<z.ZodObject<TShape>>

export interface ToolConfig<TClient, TShape extends ToolShape = ToolShape> {
  name: string
  description: string
  /** The domain file the tool lives in (packages/connectors/engine/engine-connector/AGENTS.md). */
  category?: string
  inputSchema?: TShape
  /** An object schema: MCP's `structuredContent` is an object. */
  outputSchema?: z.ZodObject
  annotations?: ToolAnnotations
  /**
   * A model tool a view calls as well (the engine list, say): stamps `forViews`, so a page may
   * call it through the web app's forward, and a view through `window.openai.callTool`. A read
   * only.
   */
  forViews?: boolean
  /**
   * `ctx` is the SDK's per-call context (`ctx.mcpReq.signal` aborts with the request); optional
   * so a test calls the handler as `(client, args)`. The caller comes from the ambient request
   * info (`callerCacheKey`), never from `ctx`.
   */
  handler: (client: TClient, args: ToolArgs<TShape>, ctx?: ServerContext) => Promise<unknown>
  /**
   * What a write's audit line names (write-audit.ts): the arguments that say what it acts on and
   * its reason, the engine it goes to, which failures refused it and what its texts mask. Every
   * write logs its line, with or without this; a read logs none.
   */
  audit?: WriteAudit<ToolArgs<TShape>>
  /**
   * What the plan of a destructive or bulk write shows (write-plan.ts): the requests it sends and
   * the engine it goes to. Such a write answers a call without `planToken` with its plan, with or
   * without this; of any other write only the calls `when` names do, and a read ignores it.
   */
  plan?: WritePlan<TClient, ToolArgs<TShape>>
}

/** What a registrar takes besides its server and client. */
export interface ToolRegistrarOptions {
  /**
   * A signer of plans of its own (a test's). Without it, the boot's (`MCP_PLAN_KEYS`) while the
   * boot registers its modules (`registeringWith`), else one of this process alone.
   */
  plans?: PlanSigner
}

/** What `createToolRegistrar` returns: a module's tool files take it as `register`. */
export type ToolRegistrar<TClient> = <TShape extends ToolShape = ToolShape>(
  config: ToolConfig<TClient, TShape>,
) => void

const textResult = (text: string) => ({
  content: [{ type: "text" as const, text }],
  _meta: { mimeType: "text/plain" },
})

const objectResult = (data: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data,
  _meta: { mimeType: "application/json" },
})

/**
 * A scalar under a declared outputSchema would be an opaque protocol error: name it instead. A
 * plan the client asks the person to run (plan-elicitation.ts) goes as it is.
 */
function toResult(result: unknown, config: { name: string; outputSchema?: unknown }) {
  if (isInputRequiredResult(result)) return result
  if (Array.isArray(result)) return objectResult({ data: result })
  if (result !== null && typeof result === "object") {
    return objectResult(result as Record<string, unknown>)
  }
  if (config.outputSchema) {
    const kind = result === null ? "null" : typeof result
    throw new Error(
      `Tool "${config.name}" declares an outputSchema but its handler returned a ${kind} value; ` +
        `structured output must be an object or array.`,
    )
  }
  if (result !== undefined && result !== null) return textResult(JSON.stringify(result, null, 2))
  return textResult("Success (no content returned)")
}

/** The signer of the boot whose modules register now, whichever registrar they build. */
let bootPlans: PlanSigner | undefined

/** The signer of a registrar outside any boot (a test's): this process's own, made once. */
let processPlans: PlanSigner | undefined

/**
 * Runs `register` with `plans` as the signer of every tool that plans registered within it, by a
 * registrar however its module built it: the boot's keys reach every module, none passes them on.
 */
export function registeringWith<T>(plans: PlanSigner, register: () => T): T {
  const outer = bootPlans
  bootPlans = plans
  try {
    return register()
  } finally {
    bootPlans = outer
  }
}

/** `config`'s handler as the registrar runs it: audited, and behind its plan where it needs one. */
function plannedHandler<TClient, TShape extends ToolShape>(
  config: ToolConfig<TClient, TShape>,
  plans: PlanSigner | undefined,
) {
  const direct = withWriteAudit(config, config.handler)
  if (!needsPlan(config as never)) return { handler: direct, input: config.inputSchema ?? {} }
  checkPlannedTool(config as never)
  const signer = plans ?? bootPlans ?? (processPlans ??= createPlanSigner())
  const confirmed = withWriteAudit(config, confirmedWrite(config, signer, config.handler))
  const step = withPlanAudit(config, planStep(config, signer))
  return {
    handler: plannedFirst(config, signer, { confirmed, step, direct }),
    input: plannedInput(config.inputSchema),
  }
}

/**
 * Every operations tool registers here (AGENTS.md invariant 1), through the SDK's `registerTool`:
 * strict input (an unknown key is a tool error naming the valid keys), a throw as
 * `[code] message`, the result mirrored into `structuredContent`, one audit line per call of a
 * write (write-audit.ts), and a destructive or bulk write, or a call its `plan.when` names, behind
 * its plan (write-plan.ts). The handler gets `(client, args, ctx)`.
 */
export function createToolRegistrar<TClient>(
  server: ModuleServer,
  client: TClient,
  options: ToolRegistrarOptions = {},
): ToolRegistrar<TClient> {
  return <TShape extends ToolShape>(config: ToolConfig<TClient, TShape>) => {
    const { handler, input } = plannedHandler(config, options.plans)
    server.registerTool(
      config.name,
      {
        description: config.description,
        inputSchema: strictToolInput(input),
        ...(config.outputSchema !== undefined && { outputSchema: config.outputSchema }),
        ...(config.annotations !== undefined && { annotations: config.annotations }),
        ...(config.forViews === true && forViews),
      },
      // The SDK validates the args against the schema above before the callback runs; the
      // callback sees the erased `ToolArgs`, the handler its own shape.
      withToolErrors(async (args: ToolArgs, ctx: ServerContext) =>
        toResult(await handler(client, args as ToolArgs<TShape>, ctx), config),
      ),
    )
  }
}
