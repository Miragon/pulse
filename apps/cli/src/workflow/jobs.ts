/**
 * Executing a job, shared by advance (timers, async jobs), `retry --now` and
 * `wait --execute-jobs`. The engine reports a job that ran and failed as 404 (the job stays with
 * one retry less), so every error of the engine is checked against the job itself.
 */

import { causeOf, type Rec, records, str } from "@miragon/pulse-c7-core"
import type { EnginePort } from "../engine-port/engine-port.js"
import { PulseCliError } from "../errors.js"
import { compact } from "../util.js"

export type JobOutcome =
  | { readonly result: "executed"; readonly executedBy?: "jobExecutor" }
  | {
      readonly result: "failed"
      readonly jobId: string
      readonly message: string
      readonly rootCause: string
      readonly activityId?: string
      readonly processInstanceId?: string
    }

/** Delay before reading a job again after an optimistic locking conflict. */
const CONFLICT_DELAY_MS = 250

const EXECUTED: JobOutcome = { result: "executed" }
const BY_JOB_EXECUTOR: JobOutcome = { result: "executed", executedBy: "jobExecutor" }

/** The job executor ran the job at the same time. */
function isConflict(error: PulseCliError): boolean {
  const text = `${error.details.engineType ?? ""} ${error.details.engineMessage ?? ""}`
  return text.includes("OptimisticLockingException")
}

/**
 * An error answer of the engine about the job: it names an exception of the engine and is no 401
 * or 403. A gateway's 429 (whatever type it states), 502 or 504, a deadline and a broken connection are failed requests: what
 * the job's stacktrace says is older than they are.
 */
function isJobError(error: unknown): error is PulseCliError {
  if (!(error instanceof PulseCliError)) return false
  const { status, engineType, mayHaveApplied } = error.details
  if (status === 401 || status === 403 || status === 429) return false
  return isConflict(error) || (engineType !== undefined && mayHaveApplied !== true)
}

function jobInput(jobId: string) {
  return { pathArgs: [jobId], query: {} }
}

async function findJob(port: EnginePort, jobId: string): Promise<Rec | undefined> {
  return records([await port.find("getJob", jobInput(jobId))])[0]
}

/** What a read gives; undefined where it fails. */
async function attempted<T>(read: Promise<T>): Promise<{ readonly value: T } | undefined> {
  try {
    return { value: await read }
  } catch (error) {
    if (error instanceof PulseCliError) return undefined
    throw error
  }
}

/** The engine's words for a job it does not know (any more). */
const NO_JOB = "No job found with id"

/**
 * The job still exists: it failed (cause from its stacktrace); else someone else ran it. A read
 * that fails leaves the cause to the engine's message and never hides its answer: the job ran, and
 * a caller that does not know would run it again.
 */
async function afterError(
  port: EnginePort,
  jobId: string,
  error: PulseCliError,
): Promise<JobOutcome> {
  const message = error.details.engineMessage ?? error.message
  const read = await attempted(findJob(port, jobId))
  const job = read?.value
  if (read === undefined ? message.includes(NO_JOB) : job === undefined) return BY_JOB_EXECUTOR
  const stacktrace = job && (await attempted(port.text("getStacktrace", [jobId])))
  return {
    result: "failed",
    jobId,
    message,
    rootCause: causeOf(stacktrace?.value, message),
    ...(job &&
      compact({
        activityId: str(job, "failedActivityId"),
        processInstanceId: str(job, "processInstanceId"),
      })),
  }
}

async function execute(port: EnginePort, jobId: string): Promise<PulseCliError | undefined> {
  try {
    await port.call("executeJob", jobInput(jobId))
    return undefined
  } catch (error) {
    if (isJobError(error)) return error
    throw error
  }
}

/** Executes a job: `executed` (maybe by the job executor first) or `failed` with its root cause. */
export async function executeJob(
  port: EnginePort,
  jobId: string,
  sleep: (ms: number) => Promise<void>,
): Promise<JobOutcome> {
  const error = await execute(port, jobId)
  if (error === undefined) return EXECUTED
  if (!isConflict(error)) return afterError(port, jobId, error)
  await sleep(CONFLICT_DELAY_MS)
  const read = await attempted(findJob(port, jobId))
  if (read === undefined) return afterError(port, jobId, error)
  if (read.value === undefined) return BY_JOB_EXECUTOR
  const second = await execute(port, jobId)
  return second === undefined ? EXECUTED : afterError(port, jobId, second)
}
