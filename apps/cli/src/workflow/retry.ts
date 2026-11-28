/**
 * `pulse retry`: sets the retries of the failed jobs and external tasks behind
 * open incidents (root causes only), optionally executes the jobs at once (`--now`) and reports
 * per incident what happened; a retry by key of one process with `--tenant-id` or
 * `--without-tenant-id` (retry-incidents.ts).
 */

import {
  type EndedInstance,
  isMissing,
  mapLimit,
  missingRoots,
  PARALLEL,
  type PlanEntry,
  planRetry,
  records,
  type RetryMode,
} from "@miragon/pulse-c7-core"
import type { EnginePort } from "../engine-port/engine-port.js"
import { PulseCliError, usageError } from "../errors.js"
import { compact, omit } from "../util.js"
import { loadView } from "./inspect.js"
import { executeJob } from "./jobs.js"
import { type JobFailure, jobFailedError } from "./outcomes.js"
import {
  checkRetryCount,
  executeWrite,
  retriesWrite,
  retryHeading,
  retryMode,
  retryPlanView,
  skipNext,
} from "./retry-plan.js"
import { incidentById, loadIncidents, type RetrySource } from "./retry-incidents.js"
import { checkSelection } from "./select.js"
import type { InstanceView, WorkflowResult } from "./types.js"
import { checkUntil } from "./until-check.js"
import { type WaitDeps, type WaitResult, type WaitSettings, waitAndInspect } from "./wait.js"

export interface RetryOptions extends RetrySource {
  readonly retries: number
  /** `--now`: execute the retried jobs right away. */
  readonly executeNow: boolean
  readonly wait?: WaitSettings
  readonly variablesShown: boolean
  readonly dryRun: boolean
}

type Result = "retried" | "succeeded" | "failed" | "skipped" | "gone" | "error"

interface RetryEntryView {
  readonly incidentId: string
  readonly type: string
  readonly activityId: string
  readonly processInstanceId: string
  readonly jobId?: string
  readonly externalTaskId?: string
  readonly action: string
  readonly result: Result
  readonly rootCause?: string
  /** The message of a request that failed (`error`). */
  readonly error?: string
  readonly next?: string
}

export interface RetryView {
  readonly retried: number
  readonly succeeded: number
  readonly failed: number
  readonly skipped: number
  readonly gone: number
  /** Retries whose request failed; only when there are any (the first error follows the view). */
  readonly errors?: number
  readonly incidents: readonly RetryEntryView[]
  readonly instance?: InstanceView | EndedInstance
}

/**
 * A job or external task that no longer exists (its incident was resolved meanwhile): external
 * tasks answer 404 (a missing resource by c7-core's `isMissing`), jobs 500
 * `ENGINE-13053 No job found with id` (verified on all three engines).
 */
function isGone(port: EnginePort, error: unknown): boolean {
  if (isMissing(port.failure(error))) return true
  if (!(error instanceof PulseCliError) || error.details.status !== 500) return false
  return /ENGINE-13053|No job found/.test(error.details.engineMessage ?? error.message)
}

interface Outcome {
  readonly entry: PlanEntry
  readonly result: Result
  readonly failure?: JobFailure
  /** The error of a request that failed (`error`). */
  readonly error?: PulseCliError
}

/** Sets the retries; `gone` for a resource resolved meanwhile, `error` for a failed request. */
async function setRetries(port: EnginePort, entry: PlanEntry, retries: number): Promise<Outcome> {
  const write = retriesWrite(entry, retries)
  if (write === undefined) return { entry, result: "skipped" }
  try {
    await port.call(write.operationId, write.input)
    return { entry, result: "retried" }
  } catch (error) {
    if (isGone(port, error)) return { entry, result: "gone" }
    if (error instanceof PulseCliError) return { entry, result: "error", error }
    throw error
  }
}

/** `--now`: executes the jobs whose retries were set, one after the other. */
async function execute(deps: WaitDeps, retried: readonly Outcome[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = []
  for (const outcome of retried) {
    const { entry } = outcome
    if (outcome.result !== "retried" || entry.jobId === undefined) {
      outcomes.push(outcome)
      continue
    }
    const executed = await executeJob(deps.port, entry.jobId, deps.sleep)
    if (executed.result === "executed") {
      outcomes.push({ entry, result: "succeeded" })
      continue
    }
    const failure = omit(executed, "result")
    outcomes.push({
      entry,
      result: "failed",
      failure: {
        ...failure,
        processInstanceId: failure.processInstanceId ?? entry.processInstanceId,
      },
    })
  }
  return outcomes
}

function entryView(outcome: Outcome, options: RetryOptions): RetryEntryView {
  const { entry } = outcome
  const execute = options.executeNow && entry.jobId !== undefined ? ", execute" : ""
  let next: string | undefined
  if (outcome.result === "failed") next = `pulse inspect ${entry.processInstanceId} --stacktrace`
  if (outcome.result === "skipped") next = skipNext(entry)
  return {
    incidentId: entry.incidentId,
    type: entry.type,
    activityId: entry.activityId,
    processInstanceId: entry.processInstanceId,
    ...compact({ jobId: entry.jobId, externalTaskId: entry.externalTaskId }),
    action: entry.action === "skip" ? "none" : `retries=${options.retries}${execute}`,
    result: outcome.result,
    ...compact({ rootCause: outcome.failure?.rootCause, error: outcome.error?.message, next }),
  }
}

function report(outcomes: readonly Outcome[], options: RetryOptions): RetryView {
  const incidents = outcomes.map((outcome) => entryView(outcome, options))
  const count = (...results: Result[]) =>
    incidents.filter((entry) => results.includes(entry.result)).length
  const errors = count("error")
  return {
    retried: count("retried", "succeeded", "failed"),
    succeeded: count("succeeded"),
    failed: count("failed"),
    skipped: count("skipped"),
    gone: count("gone"),
    ...compact({ errors: errors > 0 ? errors : undefined }),
    incidents,
  }
}

/** Plans the retries: loads the incidents and their root causes. */
async function plan(port: EnginePort, mode: RetryMode, options: RetryOptions) {
  const loaded = await loadIncidents(port, mode, options)
  const roots = await mapLimit(missingRoots(loaded.incidents), PARALLEL, (id) =>
    incidentById(port, id),
  )
  const entries = planRetry([...loaded.incidents, ...records(roots)], options.filter)
  checkRetryCount(entries, loaded.truncated, options.selection.processDefinitionKey)
  return { entries, instanceId: loaded.instanceId }
}

function dryRun(mode: RetryMode, entries: readonly PlanEntry[], options: RetryOptions) {
  const writes = entries.flatMap((entry) => retriesWrite(entry, options.retries) ?? [])
  const executes = options.executeNow ? entries.flatMap((entry) => executeWrite(entry) ?? []) : []
  const heading = retryHeading(options.selection.processDefinitionKey, options.tenantId)
  return {
    kind: "dry-run" as const,
    plan: retryPlanView(mode, entries, options.tenantId),
    ...compact({ heading }),
    requests: [...writes, ...executes],
  }
}

/**
 * The instance after the retries: after waiting with `--wait`, at once after a failure. A failed
 * read is reported after the retry report (never lost).
 */
async function instanceAfter(
  deps: WaitDeps,
  target: { readonly id: string; readonly wait: WaitSettings },
  options: RetryOptions,
  failed: boolean,
): Promise<Partial<WaitResult>> {
  const { id, wait } = target
  const inspect = { variables: options.variablesShown, history: false, stacktrace: false }
  try {
    if (failed) return { view: await loadView(deps.port, id, inspect) }
    return await waitAndInspect(deps, { id, known: true }, wait, inspect)
  } catch (error) {
    if (error instanceof PulseCliError) return { failure: error }
    throw error
  }
}

/**
 * The retries and, with `--now`, the executions. Every entry is reported, also after a failed
 * request (its error follows the report); else JOB_FAILED for the jobs that failed again.
 */
async function apply(deps: WaitDeps, entries: readonly PlanEntry[], options: RetryOptions) {
  const retried = await mapLimit(entries, PARALLEL, (entry) =>
    setRetries(deps.port, entry, options.retries),
  )
  const outcomes = options.executeNow ? await execute(deps, retried) : retried
  const view = report(outcomes, options)
  const error = outcomes.find((outcome) => outcome.error !== undefined)?.error
  const failures = outcomes.flatMap((outcome) => outcome.failure ?? [])
  const failed = view.incidents.filter((entry) => entry.result === "failed")
  const jobFailure = failures.length > 0 ? jobFailedError(failures, failed) : undefined
  return { view, failure: error ?? jobFailure }
}

function checkMode(mode: RetryMode, options: RetryOptions): void {
  if (mode === "instance") checkSelection(options.selection)
  else if (options.wait !== undefined) {
    throw usageError(
      "--wait and --until need a process instance",
      "Select one by id, --business-key, or --process-definition-key with --latest.",
    )
  }
}

export async function retry(
  deps: WaitDeps,
  options: RetryOptions,
): Promise<WorkflowResult<RetryView>> {
  const mode = retryMode(options.selection, options.incidentIds)
  checkMode(mode, options)
  const { entries, instanceId } = await plan(deps.port, mode, options)
  if (options.wait !== undefined && instanceId !== undefined) {
    await checkUntil(deps.port, instanceId, options.wait.conditions)
  }
  if (options.dryRun) return dryRun(mode, entries, options)
  const { view, failure: applied } = await apply(deps, entries, options)
  const { wait } = options
  if (wait === undefined || instanceId === undefined) {
    return { kind: "view", view, ...compact({ failure: applied }) }
  }
  const target = { id: instanceId, wait }
  const after = await instanceAfter(deps, target, options, applied !== undefined)
  const failure = applied ?? after.failure
  return {
    kind: "view",
    view: { ...view, ...compact({ instance: after.view }) },
    ...compact({ failure }),
  }
}
