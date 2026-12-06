import type { DefinitionId, InstanceId } from "../../model/ids.js"
import type { ProcessRuntime } from "../../ports/process-runtime.js"
import type { SeededWorld } from "./harness.js"
import type { JobInstanceAlias } from "./world/job-world.js"

export interface SeededJobWorld {
  readonly definitionId: DefinitionId
  readonly instanceIds: Readonly<Record<JobInstanceAlias, InstanceId>>
}

export interface JobHarness {
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
  readonly jobWorld: SeededJobWorld
}

export type PrepareJobHarness = () => Promise<JobHarness>

export interface JobConformanceCase {
  readonly name: string
  run(harness: JobHarness): Promise<void>
}

export const JOB_CASE = {
  jobRetriesLeft:
    "jobs: a job failed with retries left is an open job of its instance, version and element, never one without retries, listed after them",
  jobsEnded:
    "jobs: a completed job and the job of a canceled instance that ran out of retries are listed and counted nowhere",
} as const

export type JobCaseName = (typeof JOB_CASE)[keyof typeof JOB_CASE]
