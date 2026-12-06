/**
 * The seed of the conformance kit's job world (`WORLD_JOB` and `WORLD_JOB_INSTANCES` of
 * @miragon/pulse-engine-core/testing) into a C7 engine of the family: one version of a process
 * whose one task runs as a job (`asyncBefore`) and fails while its instance's `outcome` is not
 * `completed`, retried an hour later (`failedJobRetryTimeCycle` R3/PT1H), and one instance per
 * outcome. The job of `retriesLeft` fails once and keeps its retries; that of `completed` runs and
 * its instance ends; that of `canceled` fails once, runs out of retries (its retries set to 0, which
 * raises its incident) and its instance is canceled, which deletes the job. A harness seeds it
 * after the read laws ran, since the read world's engine-wide reads would count its instances, and
 * before the command world, whose writes fail and retry jobs of their own.
 */

import type { C7SeedEngine } from "./c7-world.js"
import {
  deploy,
  engineCall,
  jsonRequest,
  sent,
  start,
  waitForRootIncidentsOf,
} from "./seed-calls.js"

const SETTLED_WITHIN_MS = 120_000
const POLL_INTERVAL_MS = 500

/** What becomes of an instance's job: it fails with retries left, completes, or is canceled. */
export type C7JobOutcome = "retriesLeft" | "completed" | "canceled"

/**
 * The job world: its deployment, the diagram text it deploys, the instances by business key and
 * outcome, and the retries the failing job keeps after its first failure.
 */
export interface C7JobWorldPlan<Instance extends string> {
  readonly deployment: { readonly alias: string; readonly process: string }
  readonly diagram: string
  readonly instances: readonly {
    readonly businessKey: Instance
    readonly outcome: C7JobOutcome
  }[]
  readonly retriesLeft: number
}

/** The seeded job world: the version's id and each instance's id by its business key. */
export interface C7SeededJobWorld<Instance extends string> {
  readonly definitionId: string
  readonly instanceIds: Readonly<Record<Instance, string>>
}

interface JobAnswer {
  readonly id: string
  readonly retries: number
}

/** Polls `read` until it answers, `POLL_INTERVAL_MS` apart; fails once two minutes passed. */
async function until<Result>(
  engine: C7SeedEngine,
  what: string,
  read: () => Promise<Result | undefined>,
): Promise<Result> {
  for (let waited = 0; waited <= SETTLED_WITHIN_MS; waited += POLL_INTERVAL_MS) {
    const result = await read()
    if (result !== undefined) return result
    await engine.wait(POLL_INTERVAL_MS)
  }
  throw new Error(`the job world shows no ${what} after ${String(SETTLED_WITHIN_MS)} ms`)
}

/** The one job of `instanceId` once it failed and holds `retries`. */
function failedJobOf(engine: C7SeedEngine, instanceId: string, retries: number) {
  return until(engine, `job of ${instanceId} with ${String(retries)} retries`, async () => {
    const jobs = await engineCall<JobAnswer[]>(engine, `/job?processInstanceId=${instanceId}`)
    return jobs.find((job) => job.retries === retries)
  })
}

/** Waits until `instanceId` ran to its end. */
function ended(engine: C7SeedEngine, instanceId: string) {
  return until(engine, `end of ${instanceId}`, async () => {
    const running = await engineCall<unknown[]>(
      engine,
      `/process-instance?processInstanceIds=${instanceId}`,
    )
    return running.length === 0 ? true : undefined
  })
}

/** Runs the job of `instanceId` out of retries, waits for its incident and cancels the instance. */
async function canceledOutOfRetries(engine: C7SeedEngine, instanceId: string, retries: number) {
  const job = await failedJobOf(engine, instanceId, retries)
  await sent(engine, `/job/${job.id}/retries`, jsonRequest("PUT", { retries: 0 }))
  await waitForRootIncidentsOf(engine, [instanceId])
  await sent(engine, `/process-instance/${instanceId}?skipCustomListeners=true`, {
    method: "DELETE",
    headers: {},
    body: "",
  })
}

/** Brings the job of `instanceId` to its `outcome`. */
async function settle(
  engine: C7SeedEngine,
  instanceId: string,
  outcome: C7JobOutcome,
  retries: number,
): Promise<void> {
  if (outcome === "completed") {
    await ended(engine, instanceId)
  } else if (outcome === "canceled") {
    await canceledOutOfRetries(engine, instanceId, retries)
  } else {
    await failedJobOf(engine, instanceId, retries)
  }
}

/**
 * Deploys the job world's version, starts its instances one by one, each with its `outcome` as a
 * String variable, and brings each job to its outcome. Answers the ids as plain strings.
 */
export async function seedC7JobWorld<Instance extends string>(
  engine: C7SeedEngine,
  plan: C7JobWorldPlan<Instance>,
): Promise<C7SeededJobWorld<Instance>> {
  const definitionId = await deploy(engine, plan.deployment, plan.diagram)
  const instanceIds: Partial<Record<Instance, string>> = {}
  for (const { businessKey, outcome } of plan.instances) {
    const instance = { businessKey, deployment: plan.deployment.alias, variables: { outcome } }
    instanceIds[businessKey] = await start(engine, instance, definitionId)
  }
  const started = instanceIds as Record<Instance, string>
  for (const { businessKey, outcome } of plan.instances) {
    await settle(engine, started[businessKey], outcome, plan.retriesLeft)
  }
  return { definitionId, instanceIds: started }
}
