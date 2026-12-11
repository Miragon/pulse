/**
 * A write's answer that ran nothing (W7 (c) of #842), as the failure the view's write hooks report.
 * Where the person's chat app asked them within the call, both hooks read its two answers alike:
 * their no and an ask it handed back. `useToolMutation` also meets a plan, which only
 * `useConfirmedWrite` runs. Its code is what `describeError` words it by (`PLAN_DECLINED_CODE`,
 * `PLAN_UNANSWERED_CODE`, `PLAN_UNCONFIRMED_CODE`), since no text carries it.
 */
import { isDeclinedPlan, isUnansweredPlan, planTokenOf } from "../protocol/write-plan.js"
import {
  PLAN_DECLINED_CODE,
  PLAN_UNANSWERED_CODE,
  PLAN_UNCONFIRMED_CODE,
} from "./describe-error.js"

export class PlanNotRunError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "PlanNotRunError"
  }
}

/**
 * The answer as the failure it is where the person's chat app asked them within the call and
 * nothing ran: their no, or an ask it handed back; undefined for any other answer.
 */
export function askNotRun(answer: unknown): PlanNotRunError | undefined {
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

/**
 * Throws where `useToolMutation`'s call of `tool` ran nothing. A plan is the write's first step,
 * which only `useConfirmedWrite` runs: the person reads that nothing was sent, and the console and
 * the error's text (a failure's Details) tell the widget's developer which hook to take. The
 * person's no and an ask their chat app handed back fail as `useConfirmedWrite`'s first call
 * does, since that hook meets them alike. A write's own answer that says `declined` stays its
 * outcome.
 */
export function refusePlanStep(tool: string, answer: unknown): void {
  if (planTokenOf(answer) !== undefined) {
    const message = `${tool} answered with its plan (planned), which sends nothing: useToolMutation runs only a write that never plans. Run this write through useConfirmedWrite.`
    console.warn(`[pulse] ${message}`)
    throw new PlanNotRunError(PLAN_UNCONFIRMED_CODE, message)
  }
  const asked = askNotRun(answer)
  if (asked) throw asked
}
