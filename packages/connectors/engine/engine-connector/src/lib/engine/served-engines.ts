import {
  mayHaveApplied,
  type ToolConfig,
  type ToolRegistrar,
  type ToolShape,
} from "@miragon/pulse-widget-shell/server"
import type { EngineDialect } from "../../view-models.js"
import {
  backendFor,
  type EngineBackend,
  EngineDialectNotServedError,
  EngineNotSelectedError,
  EngineProfileRefusedError,
  EngineReadOnlyError,
  type EngineRegistry,
} from "./resolve-engine.js"
import { noteCall } from "./calls-before-writes.js"
import { edgeView } from "./floor.js"
import { dropAfterWrite, engineClientKey } from "./per-engine.js"
import { engineParamShape, engineParamShapeFor } from "./with-engine.js"
import { auditedEngineId, maskRequestCredential, refusedBeforeSending } from "./write-audit.js"

/**
 * What a tool, a feed or a cockpit route serves, its mark: the dialects whose engines it reads,
 * and whether it writes. Dialect is what Pulse can do (code), a profile which dialects a server
 * has and what its operator allows (`readOnly`): the boot registers it only where a configured
 * engine serves it, its `engine` enum offers the engines of its dialects (`offeredEngineIds`), and
 * a call to one it does not serve is refused, saying why.
 */
export interface EngineMark {
  readonly dialects: readonly EngineDialect[]
  /** A write (a tool without `readOnlyHint`): it serves no engine whose profile is read-only. */
  readonly write?: boolean
}

/** Whether `mark` serves the configured engine `backend`. */
function serves(backend: EngineBackend, mark: EngineMark): boolean {
  return mark.dialects.includes(backend.dialect) && !(mark.write === true && backend.readOnly)
}

/** The usable engines `mark` serves, in the order of the profiles: with none it is not offered. */
export function servedEngineIds(registry: EngineRegistry, mark: EngineMark): string[] {
  return [...registry.backends]
    .filter(([, backend]) => serves(backend, mark))
    .map(([engineId]) => engineId)
}

/**
 * The `engine` values a call of `mark` offers, in the order of the profiles: the engines of its
 * dialects, under a write a read-only one too (owner decision 2026-12-09), and a refused profile of
 * one of its dialects or of none the parser read, so a call to either is refused by the net and
 * says why (ENGINE_READ_ONLY with its reason, ENGINE_PROFILE_REFUSED), never by its input.
 */
export function offeredEngineIds(registry: EngineRegistry, mark: EngineMark): string[] {
  return registry.engineIds.filter((engineId) => {
    const backend = registry.backends.get(engineId)
    if (backend !== undefined) return mark.dialects.includes(backend.dialect)
    const dialect = registry.refused.get(engineId)?.dialect
    return (
      registry.refused.has(engineId) && (dialect === undefined || mark.dialects.includes(dialect))
    )
  })
}

/**
 * The engine a call of `mark` goes to (`backendFor`). Without one selected, ENGINE_NOT_SELECTED
 * names the engines `mark` serves, never one the net refuses (another dialect's, or a read-only
 * one under a write, which its enum offers so a call to it says why).
 */
function selectedBackend(
  override: string | undefined,
  registry: EngineRegistry,
  mark: EngineMark,
): { engineId: string; backend: EngineBackend } {
  try {
    return backendFor(override, registry)
  } catch (e) {
    if (!(e instanceof EngineNotSelectedError)) throw e
    const served = new Set(servedEngineIds(registry, mark))
    throw new EngineNotSelectedError(registry.engines.filter(({ id }) => served.has(id)))
  }
}

/**
 * The call-time net of `mark`, before anything resolves a client or sends: the engine a call goes
 * to by `backendFor`'s precedence, never rerouted. A refused profile fails with
 * ENGINE_PROFILE_REFUSED, an engine of a dialect `mark` does not serve with
 * ENGINE_DIALECT_NOT_SERVED, a read-only one under a write with ENGINE_READ_ONLY, which a write's
 * enum offers so a call naming one hears why. The enum keeps a model from naming another dialect's
 * engine; the net holds above all for a call without `engine`, whose default no enum narrows.
 */
export function engineServing(
  override: string | undefined,
  registry: EngineRegistry,
  mark: EngineMark,
): string {
  const { engineId, backend } = selectedBackend(override, registry, mark)
  if (!mark.dialects.includes(backend.dialect)) {
    throw new EngineDialectNotServedError(engineId, backend, mark.dialects)
  }
  if (mark.write === true && backend.readOnly) {
    const reason = backend.dialect === "c7" ? undefined : backend.readOnlyReason
    throw new EngineReadOnlyError(engineId, reason)
  }
  return engineId
}

/**
 * Where a write's plan goes (widget-shell's write-plan.ts): the engine `engineServing` picks, so a
 * plan refuses what its write would, and the environment its profile states.
 */
function planTarget(override: string | undefined, registry: EngineRegistry, mark: EngineMark) {
  const engine = engineServing(override, registry, mark)
  const environment = registry.engines.find(({ id }) => id === engine)?.environment
  return environment === undefined ? { engine } : { engine, environment }
}

/** The failures the cockpit's picker shows instead of an engine's view. */
const PICKER_FAILURES = [
  EngineNotSelectedError,
  EngineProfileRefusedError,
  EngineDialectNotServedError,
] as const

/**
 * Where the cockpit opens without a view: the engine every call would route to, when its start
 * route (`mark`) serves it, or `null` for the picker (no engine selected, a refused one or one
 * the route does not serve, which the picker shows). Any other error propagates.
 */
export function cockpitEngineId(
  override: string | undefined,
  registry: EngineRegistry,
  mark: EngineMark,
): string | null {
  try {
    return engineServing(override, registry, mark)
  } catch (e) {
    if (PICKER_FAILURES.some((failure) => e instanceof failure)) return null
    throw e
  }
}

/** A tool of the engine module: the registrar's config with its mark beside its annotations. */
export interface EngineToolConfig<TShape extends ToolShape = ToolShape> extends ToolConfig<
  EngineRegistry,
  TShape
> {
  /** The dialects whose engines it serves; a write serves no read-only engine besides. */
  dialects: readonly EngineDialect[]
}

/** What the engine module's tool files take as `register`. */
export type EngineToolRegistrar = <TShape extends ToolShape = ToolShape>(
  config: EngineToolConfig<TShape>,
) => void

/** The `engine` argument of a call, when it names one. */
function engineArg(args: unknown): string | undefined {
  const engine = (args as { engine?: unknown } | undefined)?.engine
  return typeof engine === "string" ? engine : undefined
}

/**
 * After a write that answered or may have applied (`mayHaveApplied`), whose caller is told to check
 * the state before it writes again, on the engine it went to: the floors a write changes
 * (`dropOnWrite`: the definition statistics, the health, the engine screen's processes and the
 * incident list's first page among them; on a cluster its incident scan, its health, its jobs,
 * causes and counts too) drop that engine's entries for every caller, so the views the write
 * invalidates count anew (`dropAfterWrite`): a Camunda 7 engine's by its client, a cluster's, which
 * every caller shares, by its backend (`runtimeEngineKey`).
 */
function afterWrite(registry: EngineRegistry, engineId: string): void {
  const backend = registry.backends.get(engineId)
  if (backend === undefined) return
  dropAfterWrite(backend.dialect === "c7" ? engineClientKey(backend.client) : backend)
}

/**
 * Every registrar tool by its mark: registered only where a configured engine serves it (a write
 * only where one is writable), the `engine` placeholder's enum the engines it offers, and the
 * call-time net (`engineServing`) before the handler of every tool that goes to an engine, by an
 * `engine` field of any shape or as a write, so the net never hangs on the placeholder. What a read
 * answers is one view (`edgeView`). After a write that answered or may have applied, its engine's
 * floors that a write changes go (`afterWrite`); its audit line names the engine the call goes to,
 * calls the net's refusals refused and masks the request's credential where it is one, and the plan
 * of a write that plans names that engine and its environment, refusing as the net does with the
 * audit line of a refused write, its token bound to it and not to `engine`. A read without an
 * `engine` field (the engine list, which reads none) keeps its config as it is; a tool with its own
 * `engine` field keeps that field.
 */
export function withServedEngines(
  register: ToolRegistrar<EngineRegistry>,
  registry: EngineRegistry,
): EngineToolRegistrar {
  return <TShape extends ToolShape>({ dialects, ...config }: EngineToolConfig<TShape>) => {
    const mark: EngineMark = { dialects, write: config.annotations?.readOnlyHint !== true }
    if (servedEngineIds(registry, mark).length === 0) return
    const shape = config.inputSchema
    if (shape?.engine === undefined && mark.write !== true) {
      register(config)
      return
    }
    const { handler } = config
    // Same field, narrower values: the handler's `engine?: string` holds.
    const offered =
      shape?.engine === engineParamShape.engine
        ? { inputSchema: { ...shape, ...engineParamShapeFor(offeredEngineIds(registry, mark)) } }
        : {}
    register({
      ...config,
      ...offered,
      audit: {
        ...config.audit,
        engine: (args) => auditedEngineId(engineArg(args), registry),
        refused: refusedBeforeSending,
        mask: (text, args) =>
          maskRequestCredential(text, auditedEngineId(engineArg(args), registry), registry),
      },
      plan: {
        ...config.plan,
        target: (args, reg) => planTarget(engineArg(args), reg, mark),
        routedBy: "engine",
      },
      handler: async (reg, args, ctx) => {
        noteCall()
        const engineId = engineServing(engineArg(args), reg, mark)
        if (mark.write !== true) return edgeView(async () => handler(reg, args, ctx))
        try {
          const result = await handler(reg, args, ctx)
          afterWrite(reg, engineId)
          return result
        } catch (error) {
          if (mayHaveApplied(error)) afterWrite(reg, engineId)
          throw error
        }
      },
    })
  }
}
