import { useState } from "react"
import { useResetOnChange } from "@miragon/pulse-ui"
import {
  askNotRun,
  decodeToolResult,
  isDeclinedPlan,
  isPermanentError,
  PLAN_TOKEN,
  planTokenOf,
  useActionFeedback,
  useQueryClient,
  useHostWrites,
  useViewHost,
  type ConfirmTarget,
  type QueryClient,
  type ViewHost,
} from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_CANCEL_PROCESS_INSTANCE,
  ENGINE_CHANGE_VARIABLE,
  type EngineWidgetAction,
} from "../../tool-names.js"
import type { EngineDialect } from "../../view-models.js"
import { useCanRun, useClusterRetryTypes } from "../widget-actions.js"
import { useWriteFocus } from "./write-focus.js"
import { WRITE_POLICY } from "./write-policy.js"

export type TargetLine = ConfirmTarget

/** Names the target and uses unconfusable buttons ("Keep instance", never a bare "Cancel"). */
export interface ActionConfirmation {
  title: string
  description: string
  /** A confirmation that names nothing is not one. */
  target: readonly [TargetLine, ...TargetLine[]]
  confirmLabel: string
  keepLabel: string
  destructive?: boolean
  /**
   * A reason the person gives in the dialog, which the write takes as its `reason` argument (a
   * contract cancel, W11 (a) of #842): its field's label, its hint, and the words of a blank one.
   */
  reason?: { label: string; hint: string; required: string }
}

/** U9: toasts that name the object, never a silent row change. */
export interface WriteFeedback<TResult> {
  success: string | ((result: TResult) => string)
  /**
   * Not raised for a confirmed write, whose dialog says the failure, nor for a refusal no retry
   * changes (a read-only engine): the control's own error says it, once (`errorSaid`).
   */
  failure: string
}

interface RunOptions<TResult> {
  confirm?: ActionConfirmation
  feedback: WriteFeedback<TResult>
  onSuccess?: (result: TResult) => void
  onError?: (error: Error) => void
}

/**
 * The host (a page writes nothing), the toolset and the engine's profile decide
 * (`engine_widget_actions_data`), AND `available`.
 */
export interface EngineActionOptions<TArgs> {
  tool: EngineWidgetAction
  /**
   * The engine the write goes to: none runs on one whose profile is read-only. Required, so no
   * call site forgets it; undefined (the default engine) stays closed while any profile is.
   */
  engine: string | undefined
  target?: (args: TArgs) => string
  /** The optimistic success marks drop when its identity changes. */
  resetOn?: unknown
  /** False for an ended, cancelled, unconfirmed or (for task completion) suspended subject. */
  available?: boolean
}

export interface EngineAction<TArgs, TResult> {
  /** Render the control only when true: hidden, never disabled. */
  readonly allowed: boolean
  run: (args: TArgs, options: RunOptions<TResult>) => void
  pending: (target?: string) => boolean
  /** Optimistic state until fresh server data (`resetOn`) replaces it. */
  readonly done: ReadonlyMap<string, { args: TArgs; result: TResult }>
  /**
   * The failure of the write on `target` as it was thrown, its code kept, which `describeError`
   * words (`WriteError`, the dialog): an ask the chat app handed back reads as one.
   */
  error: (target?: string) => Error | null
  /**
   * Whether the failure on `target` was said aloud already, by its toast or by the dialog that
   * confirmed the write: the control's own error line then shows it on screen only, never as a
   * second live region (`lib/write-focus.ts`, one announcer per outcome).
   */
  errorSaid: (target?: string) => boolean
  readonly confirmation: { target: string; spec: ActionConfirmation } | null
  /** Runs the asked write, with what the dialog adds to its arguments (its `reason`). */
  confirm: (added?: Readonly<Record<string, unknown>>) => void
  dismiss: () => void
}

interface Asked<TArgs, TResult> {
  args: TArgs
  options: RunOptions<TResult>
  /** Built once per question: a stable identity for the dialog. */
  confirmation: { target: string; spec: ActionConfirmation }
}

/** A failed write's error, and whether a toast or its dialog said it aloud. */
interface Failure {
  error: Error
  said: boolean
}

interface ActionState<TArgs, TResult> {
  pending: ReadonlySet<string>
  done: ReadonlyMap<string, { args: TArgs; result: TResult }>
  errors: ReadonlyMap<string, Failure>
  asked: Asked<TArgs, TResult> | null
}

const SINGLE = ""
const SINGLE_TARGET = () => SINGLE

function withEntry<K, V>(map: ReadonlyMap<K, V>, key: K, value: V): Map<K, V> {
  return new Map(map).set(key, value)
}

function without<K, V>(map: ReadonlyMap<K, V>, key: K): Map<K, V> {
  const next = new Map(map)
  next.delete(key)
  return next
}

function withoutMember<K>(set: ReadonlySet<K>, key: K): Set<K> {
  const next = new Set(set)
  next.delete(key)
  return next
}

/**
 * A destructive write answers its plan first (W7 (c) of #842): the person confirmed it in the
 * dialog its policy asks for (`widget-actions.plans.test.ts`), so its token goes back at once.
 * A chat app that elicits asks them again within the call; an ask it hands back sent nothing.
 * A customer's widget runs this step through widget-shell's `useConfirmedWrite`, which sends the
 * plan's call first and asks on its plan; the cockpit asks before any call (test-host's
 * destructive-writes.spec.ts) and takes a declined plan as a dismissed dialog, so it keeps its
 * own step and calls the host itself: `useToolMutation` suits only a write that never plans.
 * Neither call takes a signal, since a write sent is never cancelled; an `isError` answer throws,
 * and so does an ask handed back, as widget-shell's failure (`askNotRun`), whose code
 * `describeError` words.
 */
async function writeThrough<TResult>(
  callTool: ViewHost["callTool"],
  tool: EngineWidgetAction,
  args: Record<string, unknown>,
): Promise<TResult> {
  const send = async (sent: object) => decodeToolResult<unknown>(await callTool(tool, sent))
  const answer = await send(args)
  const token = planTokenOf(answer)
  const result = token === undefined ? answer : await send({ ...args, [PLAN_TOKEN]: token })
  const unanswered = isDeclinedPlan(result) ? undefined : askNotRun(result)
  if (unanswered) throw unanswered
  return result as TResult
}

/** By key namespace across every engine: a cheap over-approximation. */
function invalidateAfter(client: QueryClient, tool: EngineWidgetAction): void {
  for (const namespace of WRITE_POLICY[tool].invalidates) {
    void client.invalidateQueries({ queryKey: [namespace] })
  }
}

/**
 * The gate of one write on `engine`, for a surface that only words an offer (fix or diagnose)
 * without running the write itself: the host lets a view write (a page outside a chat writes
 * nothing, so it never asks the gate feed) AND the deployment offers it. Fail-closed until the
 * gate feed answered; the gate stays in this primitive (`src/widget-actions.test.ts`).
 */
export function useActionAllowed(tool: EngineWidgetAction, engine: string | undefined): boolean {
  const writes = useHostWrites()
  const canRun = useCanRun(writes)
  return writes && canRun(tool, engine)
}

/**
 * Whether the retry of `engine`'s dialect runs there: Camunda 7's job retries, a cluster's contract
 * retry (#842 S6).
 */
function useRetryRuns(engine: string | undefined, dialect: EngineDialect | undefined): boolean {
  const retry = dialect === "c8" ? "engine_retry_incident" : "engine_set_job_retries"
  return useActionAllowed(retry, engine)
}

/** What this connection changes on an engine, as a view's model context says it. */
export interface EngineWrites {
  /** The retry runs, and with it the variable change; else Pulse only reads the engine here. */
  writable: boolean
  /** The cancel runs too: admin's, as are Camunda 7's modification and migration. */
  cancels: boolean
}

/**
 * What the model context of a view on `engine` may offer: nothing where this connection only reads
 * the engine, the retry and the variable change, or under admin the cancel too, a cluster's by the
 * contract (#842 S8). Read-only until the gate feed answered, as the buttons are.
 */
export function useEngineWrites(
  engine: string | undefined,
  dialect: EngineDialect | undefined,
): EngineWrites {
  const cancel =
    dialect === "c8" ? ENGINE_CANCEL_PROCESS_INSTANCE : "engine_delete_process_instance"
  return { writable: useRetryRuns(engine, dialect), cancels: useActionAllowed(cancel, engine) }
}

/**
 * The gate of a plan-a-fix hand-off on incidents of `incidentTypes`: the retry runs on `engine`
 * (`useRetryRuns`), and on a cluster it takes one of those types (the gate feed's
 * `clusterRetryTypes`, c8-core's rule, which a row's Retry follows too), since the retry is the one
 * fix of a cause Pulse runs on a cluster. Where none runs, a view hands off a diagnosis that drafts
 * a ticket (`useFixReach`).
 */
function useFixAllowed(
  engine: string | undefined,
  dialect: EngineDialect | undefined,
  incidentTypes: readonly string[],
): boolean {
  const runs = useRetryRuns(engine, dialect)
  const retried = useClusterRetryTypes(useHostWrites())
  return runs && (dialect !== "c8" || incidentTypes.some((type) => retried.includes(type)))
}

/**
 * What a hand-off of a cause may propose on an engine: its fix (`useFixAllowed`), else a change of
 * an instance's variables, else nothing, so its words say what this connection can change.
 */
export type FixReach = "fix" | "variables" | "none"

/**
 * The reach of a hand-off on incidents of `incidentTypes`: where no fix runs on a cluster, its
 * variable change may (the contract's, #842 S9), as on a writable cluster whose retry takes none of
 * those types. Such an incident stays open after the change until someone resolves it in Operate
 * (c8-core's hint), which the hand-off says. On Camunda 7 the retry and the variable change run on
 * the same engines, so a fix runs wherever a change does.
 */
export function useFixReach(
  engine: string | undefined,
  dialect: EngineDialect | undefined,
  incidentTypes: readonly string[],
): FixReach {
  const fixes = useFixAllowed(engine, dialect, incidentTypes)
  const sets = useActionAllowed(ENGINE_CHANGE_VARIABLE, engine)
  if (fixes) return "fix"
  return dialect === "c8" && sets ? "variables" : "none"
}

/** The one in-widget write primitive (`src/widget-actions.test.ts`); fail-closed until the gate feed answered. */
export function useEngineAction<TArgs extends Record<string, unknown>, TResult = unknown>({
  tool,
  engine,
  target = SINGLE_TARGET,
  resetOn,
  available = true,
}: EngineActionOptions<TArgs>): EngineAction<TArgs, TResult> {
  const allowed = useActionAllowed(tool, engine) && available
  const { callTool } = useViewHost()
  const client = useQueryClient()
  const toasts = useActionFeedback()
  const focus = useWriteFocus()
  const [state, setState] = useState<ActionState<TArgs, TResult>>({
    pending: new Set(),
    done: new Map(),
    errors: new Map(),
    asked: null,
  })
  useResetOnChange(resetOn, () => setState((s) => ({ ...s, done: new Map() })))
  // The instance ended while the dialog was open; a write in flight still shows its outcome.
  useResetOnChange(allowed, () =>
    setState((s) =>
      !allowed && s.asked && !s.pending.has(target(s.asked.args)) ? { ...s, asked: null } : s,
    ),
  )

  function execute(args: TArgs, runOptions: RunOptions<TResult>) {
    const key = target(args)
    const { feedback } = runOptions
    setState((s) => ({
      ...s,
      pending: new Set(s.pending).add(key),
      errors: without(s.errors, key),
    }))
    writeThrough<TResult>(callTool, tool, args).then(
      (result) => {
        const declined = isDeclinedPlan(result)
        setState((s) => ({
          ...s,
          pending: withoutMember(s.pending, key),
          done: declined ? s.done : withEntry(s.done, key, { args, result }),
          asked: s.asked && target(s.asked.args) === key ? null : s.asked,
        }))
        if (declined) {
          // The person said no where their chat app asked them: as a dismissed dialog, nothing said.
          focus.settled(key, false)
          return
        }
        toasts.succeeded(
          typeof feedback.success === "function" ? feedback.success(result) : feedback.success,
        )
        runOptions.onSuccess?.(result)
        focus.settled(key, true)
        invalidateAfter(client, tool)
      },
      (err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err))
        // One announcer: the toast, else the dialog that confirmed it, else the control's line.
        const toasted = !runOptions.confirm && !isPermanentError(error)
        const said = toasted || runOptions.confirm !== undefined
        setState((s) => ({
          ...s,
          pending: withoutMember(s.pending, key),
          errors: withEntry(s.errors, key, { error, said }),
        }))
        if (toasted) toasts.failed(feedback.failure, error)
        runOptions.onError?.(error)
        focus.settled(key, false)
      },
    )
  }

  function run(args: TArgs, runOptions: RunOptions<TResult>) {
    const key = target(args)
    if (!allowed || state.pending.has(key)) return
    focus.begin(key)
    if (WRITE_POLICY[tool].confirm) {
      const spec = runOptions.confirm
      if (!spec) {
        throw new Error(`${tool} asks first: run it with a confirmation that names its target`)
      }
      const asked = { args, options: runOptions, confirmation: { target: key, spec } }
      setState((s) => ({ ...s, asked, errors: without(s.errors, key) }))
      return
    }
    execute(args, runOptions)
  }

  const asked = state.asked
  // Dismissing would hide the outcome; confirming twice would write twice.
  const askedIdle = asked !== null && !state.pending.has(target(asked.args))
  return {
    allowed,
    run,
    pending: (key) => (key === undefined ? state.pending.size > 0 : state.pending.has(key)),
    done: state.done,
    error: (key = SINGLE) => state.errors.get(key)?.error ?? null,
    errorSaid: (key = SINGLE) => state.errors.get(key)?.said ?? false,
    confirmation: asked?.confirmation ?? null,
    confirm: (added) => {
      if (asked && askedIdle && allowed) execute({ ...asked.args, ...added }, asked.options)
    },
    dismiss: () => {
      if (askedIdle) setState((s) => ({ ...s, asked: null }))
    },
  }
}
