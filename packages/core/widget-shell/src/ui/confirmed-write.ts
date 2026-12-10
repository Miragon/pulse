/**
 * A widget's write through a registrar tool that may plan first (W7 (c) of #842,
 * protocol/write-plan.ts): a destructive or bulk write answers its first call with its plan and
 * sends nothing, and only a second call with the same arguments and the plan's token writes. The
 * hook does that step itself, so a plan never reads as done: `run` sends the first call, a plan
 * waits in `plan` for the person's yes in the widget's `ConfirmDialog` (which may show what it
 * says), and `confirm` sends the second, whose answer is the write's outcome. A write that plans
 * nothing runs on `run`, as `useToolMutation` runs it. Where the person's chat app asks them within
 * the call, their yes writes on `run` and their no, or an ask it hands back unanswered, sent
 * nothing; only the first call's answer is read so, in the server's shapes alone, since a call
 * with the token never asks. A token the server refuses (one expires after five minutes) drops its
 * plan, so the person starts the change again for a new one. The engine module's
 * `useEngineAction` asks before the plan's call instead, in the dialog its policy asks for, and
 * keeps its own step.
 */
import { useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { decodeToolResult } from "../protocol/tool-result.js"
import {
  isDeclinedPlan,
  isUnansweredPlan,
  PLAN_TOKEN,
  planFactsOf,
  planTokenOf,
  type PlanFacts,
} from "../protocol/write-plan.js"
import { useActionFeedback } from "./action-feedback.js"
import { classifyError, PLAN_DECLINED_CODE, PLAN_UNANSWERED_CODE } from "./describe-error.js"
import { useViewHost } from "./view-host.js"

export interface ConfirmedWriteOptions<TArgs, TResult> {
  /** The toasts that say the outcome, each naming the object. */
  feedback: {
    /** Once the write ran ("Note deleted"); never after a plan. */
    success: string | ((result: TResult, args: TArgs) => string)
    /**
     * The title of a failure while no plan waits for the person (its first call: a refusal, their
     * no where their chat app asked them, an ask it handed back) and of a plan's token the server
     * refused, whose line says why in `describeError`'s words; any other failure after their yes
     * is the plan's dialog's (`error`).
     */
    failure: string
  }
  /** Query key prefixes to invalidate once the write ran (active readers refetch). */
  invalidateKeys?: readonly (readonly unknown[])[]
  /** Once the write ran, with its answer: never a plan's. */
  onSuccess?: (result: TResult, args: TArgs) => void
}

/** A plan that waits for the person's yes: what it says, the arguments, when its token expires. */
export interface PlannedWrite<TArgs> extends PlanFacts {
  readonly args: TArgs
  /** ISO 8601; past it the server refuses the plan's token and nothing is sent. */
  readonly expiresAt: string | undefined
}

export interface ConfirmedWrite<TArgs> {
  /** Sends the write's first call; nothing while a call is under way. */
  run: (args: TArgs) => void
  /** The plan that waits for the person's yes: the dialog is open while it is not null. */
  readonly plan: PlannedWrite<TArgs> | null
  /** Sends the plan's arguments with its token: the write. */
  confirm: () => void
  /**
   * Drops a waiting plan (the person keeps things as they are): nothing more is sent. Not while
   * its call is under way, while `ConfirmDialog` keeps itself open (`pending`).
   */
  dismiss: () => void
  readonly pending: boolean
  /** Why the plan's write failed after the person's yes, for its dialog (`ConfirmDialog`'s `error`). */
  readonly error: Error | null
}

/** A plan's answer that ran nothing: the person's no, or an ask their chat app handed back. */
class PlanNotRunError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "PlanNotRunError"
  }
}

/** The answer as the failure it is where it ran nothing; undefined for any other. */
function notRun(answer: unknown): PlanNotRunError | undefined {
  if (isDeclinedPlan(answer)) {
    return new PlanNotRunError(
      PLAN_DECLINED_CODE,
      "The person said no where their chat app asked them to run the plan (declined): nothing was sent.",
    )
  }
  if (isUnansweredPlan(answer)) {
    return new PlanNotRunError(
      PLAN_UNANSWERED_CODE,
      "The chat app handed back its ask to run the plan (input_required): nothing was sent.",
    )
  }
  return undefined
}

interface Waiting<TArgs> {
  plan: PlannedWrite<TArgs>
  token: string
}

interface WriteState<TArgs> {
  waiting: Waiting<TArgs> | null
  pending: boolean
  error: Error | null
}

const IDLE = { waiting: null, pending: false, error: null } as const

/** Where a call was sent from: the first call, or the plan's yes, whose dialog says its failure. */
type Step = "run" | "confirm"

const asError = (thrown: unknown) => (thrown instanceof Error ? thrown : new Error(String(thrown)))

/** The plan `answer` is, waiting for the person's yes on `args`; undefined for any other answer. */
function waitingOf<TArgs>(answer: unknown, args: TArgs): Waiting<TArgs> | undefined {
  const token = planTokenOf(answer)
  const read = planFactsOf(answer)
  if (token === undefined || read === undefined) return undefined
  return { plan: { ...read.facts, args, expiresAt: read.expiresAt }, token }
}

/** What says a write's outcome: its toasts, the invalidation and the widget's own `onSuccess`. */
function useOutcome<TArgs, TResult>(options: ConfirmedWriteOptions<TArgs, TResult>) {
  const client = useQueryClient()
  const toasts = useActionFeedback()
  return {
    succeeded(result: TResult, args: TArgs) {
      for (const queryKey of options.invalidateKeys ?? []) {
        void client.invalidateQueries({ queryKey })
      }
      const { success } = options.feedback
      toasts.succeeded(typeof success === "function" ? success(result, args) : success)
      options.onSuccess?.(result, args)
    },
    failed: (error: Error) => toasts.failed(options.feedback.failure, error),
  }
}

/**
 * Runs `tool` as a write that may plan first (see the file's head): one call at a time, its plan
 * shown before the write, its outcome said once, by a toast, or by the plan's dialog after the
 * person's yes.
 */
export function useConfirmedWrite<
  TArgs extends object = Record<string, unknown>,
  TResult = unknown,
>(tool: string, options: ConfirmedWriteOptions<TArgs, TResult>): ConfirmedWrite<TArgs> {
  const { callTool } = useViewHost()
  const outcome = useOutcome(options)
  const busy = useRef(false)
  const [state, setState] = useState<WriteState<TArgs>>(IDLE)

  function failed(error: Error, step: Step) {
    // One announcer: the plan's dialog after the person's yes, else the toast. A refused token
    // ends its plan: the dialog closes, and the toast says to start the change again.
    const ends = step === "run" || classifyError(error).kind === "planRefused"
    if (ends) outcome.failed(error)
    setState((s) => (ends ? IDLE : { ...s, pending: false, error }))
  }

  function settle(answer: unknown, args: TArgs, step: Step) {
    // Only the first call plans or asks; the token's call answers the write.
    const waiting = step === "run" ? waitingOf(answer, args) : undefined
    const nothing = step === "run" ? notRun(answer) : undefined
    if (waiting) {
      setState({ waiting, pending: false, error: null })
    } else if (nothing) {
      failed(nothing, step)
    } else {
      setState(IDLE)
      outcome.succeeded(answer as TResult, args)
    }
  }

  function send(sent: object, args: TArgs, step: Step) {
    busy.current = true
    setState((s) => ({ ...s, pending: true, error: null }))
    // A tool's `isError` answer throws in the decoder: it fails as a transport failure does.
    void callTool(tool, sent)
      .then((result) => decodeToolResult<unknown>(result))
      .then(
        (answer) => {
          busy.current = false
          settle(answer, args, step)
        },
        (thrown: unknown) => {
          busy.current = false
          failed(asError(thrown), step)
        },
      )
  }

  const { waiting } = state
  return {
    run: (args) => {
      if (!busy.current) send(args, args, "run")
    },
    plan: waiting?.plan ?? null,
    confirm: () => {
      if (waiting && !busy.current) {
        send({ ...waiting.plan.args, [PLAN_TOKEN]: waiting.token }, waiting.plan.args, "confirm")
      }
    },
    dismiss: () => {
      if (!busy.current) setState(IDLE)
    },
    pending: state.pending,
    error: state.error,
  }
}
