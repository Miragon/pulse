/**
 * `pulse advance`: completes what a process instance waits for. Selects the
 * instance, reads where it waits, sends the writes of the chosen wait state and prints the
 * instance afterwards (optionally after waiting).
 */

import {
  type AdvanceInput,
  type EndedInstance,
  type WaitKind,
  type WaitState,
  waitId,
} from "@miragon/pulse-c7-core"
import type { EnginePort } from "../engine-port/engine-port.js"
import { PulseCliError } from "../errors.js"
import { compact, omit } from "../util.js"
import {
  advanceSteps,
  checkAdvanceInput,
  checkLock,
  checkOptions,
  checkSuspended,
  chooseWait,
} from "./advance-plan.js"

import { loadInstance, loadViewAfter } from "./inspect.js"
import { executeJob } from "./jobs.js"
import { jobFailedError } from "./outcomes.js"
import { checkSelection, type Selection, selectInstance } from "./select.js"
import type { InstanceView, PlannedWrite, WorkflowResult } from "./types.js"
import { checkUntil } from "./until-check.js"
import { type WaitDeps, type WaitResult, type WaitSettings, waitAndInspect } from "./wait.js"

interface AdvancedView {
  readonly processInstanceId: string
  readonly activityId: string
  readonly kind: WaitKind
  readonly id: string
  readonly via?: readonly string[]
  readonly executedBy?: "jobExecutor"
  /** The last request of `via` may have been applied (its error follows), those before it were. */
  readonly mayHaveApplied?: true
}

export interface AdvanceView {
  readonly advanced: AdvancedView
  /** Absent only when reading the instance after the write failed (that error follows). */
  readonly instance?: InstanceView | EndedInstance
}

export interface AdvanceOptions extends AdvanceInput {
  readonly selection: Selection
  /** `--wait` / `--until`; absent without them. */
  readonly wait?: WaitSettings
  readonly variablesShown: boolean
  readonly dryRun: boolean
}

interface Sent {
  readonly via: string[]
  readonly executedBy?: "jobExecutor"
  /** The job failed, or the write after the lock has an unknown outcome. */
  readonly failure?: PulseCliError
}

/**
 * A write that failed after the lock unlocks the task (best effort). One with an unknown outcome
 * is returned and leaves the lock: an unlock could make the engine roll back a completion still on
 * its way, or hand the task to another worker that does its work again. The lock expires by itself.
 */
async function failedAfterLock(
  port: EnginePort,
  step: PlannedWrite,
  error: unknown,
): Promise<PulseCliError> {
  if (error instanceof PulseCliError && error.details.mayHaveApplied) return error
  await port.call("unlock", { pathArgs: step.input.pathArgs, query: {} }).catch(() => undefined)
  throw error
}

/** Lock, then complete (or fail): the error of a write after the lock with an unknown outcome. */
async function lockAndSend(
  port: EnginePort,
  steps: readonly PlannedWrite[],
): Promise<PulseCliError | undefined> {
  for (const [index, step] of steps.entries()) {
    try {
      await port.call(step.operationId, step.input)
    } catch (error) {
      if (index === 0) throw error
      return failedAfterLock(port, step, error)
    }
  }
  return undefined
}

async function send(
  deps: WaitDeps,
  wait: WaitState,
  steps: readonly PlannedWrite[],
): Promise<Sent> {
  const { port } = deps
  const via = steps.map((step) => port.route(step.operationId, step.input))
  if ("jobId" in wait) {
    const outcome = await executeJob(port, wait.jobId, deps.sleep)
    if (outcome.result === "executed")
      return { via, ...compact({ executedBy: outcome.executedBy }) }
    const known = compact({ processInstanceId: wait.processInstanceId })
    return { via, failure: jobFailedError([{ ...known, ...omit(outcome, "result") }]) }
  }
  if (wait.kind === "externalTask") {
    return { via, ...compact({ failure: await lockAndSend(port, steps) }) }
  }
  for (const step of steps) await port.call(step.operationId, step.input)
  return { via }
}

/** The instance after the write; a failed read is reported after the write (never lost). */
async function after(
  deps: WaitDeps,
  id: string,
  options: AdvanceOptions,
  failure: PulseCliError | undefined,
): Promise<Partial<WaitResult>> {
  const inspect = { variables: options.variablesShown, history: false, stacktrace: false }
  try {
    if (options.wait === undefined || failure !== undefined)
      return { view: await loadViewAfter(deps.port, id, inspect, failure) }
    return await waitAndInspect(deps, { id, known: true }, options.wait, inspect)
  } catch (error) {
    if (error instanceof PulseCliError) return { failure: error }
    throw error
  }
}

export async function advance(
  deps: WaitDeps,
  options: AdvanceOptions,
): Promise<WorkflowResult<AdvanceView>> {
  checkSelection(options.selection)
  checkAdvanceInput(options)
  const id = await selectInstance(deps.port, options.selection, "advance")
  const view = await loadInstance(deps.port, id, {
    variables: false,
    history: false,
    stacktrace: false,
  })
  const wait = chooseWait(view, options.activityId, options.selection.options)
  checkOptions(wait, options)
  checkSuspended(wait)
  checkLock(wait, options, deps.now())
  if (options.wait !== undefined) await checkUntil(deps.port, id, options.wait.conditions)
  const steps = advanceSteps(wait, options)
  const advanced: AdvancedView = {
    processInstanceId: wait.processInstanceId ?? id,
    activityId: wait.activityId,
    kind: wait.kind,
    id: waitId(wait),
  }
  if (options.dryRun) return { kind: "dry-run", plan: advanced, requests: steps }
  const sent = await send(deps, wait, steps)
  const result = await after(deps, id, options, sent.failure)
  const failure = sent.failure ?? result.failure
  const { mayHaveApplied } = sent.failure?.details ?? {}
  const done: AdvancedView = {
    ...advanced,
    via: sent.via,
    ...compact({ executedBy: sent.executedBy, mayHaveApplied }),
  }
  const report: AdvanceView = { advanced: done, ...compact({ instance: result.view }) }
  return { kind: "view", view: report, ...compact({ failure }) }
}
