import { JobId } from "../../model/ids.js"
import type { JobFilter } from "../../model/queries.js"
import type { DefinitionRef, JobSummary, WaitState } from "../../model/read-models.js"
import type { FakeEngineState, FakeInstance } from "./fake-engine-state.js"
import { FakeQueries } from "./fake-queries.js"

type ProcessScope = Pick<JobFilter, "bpmnProcessId" | "definitionId" | "tenantId">

type AsyncWait = Extract<WaitState, { readonly kind: "asyncContinuation" }>

type NamedJobWait = AsyncWait & { readonly jobId: JobId }

const RETRIES_OF_A_JOB_NEVER_FAILED = 3

export class FakeJobs {
  constructor(private readonly state: FakeEngineState) {}

  matching(filter: JobFilter): readonly JobSummary[] {
    return this.state.instances
      .filter((instance) => FakeQueries.isRunning(instance.summary))
      .flatMap((instance) => this.jobsOf(instance))
      .filter((job) => FakeJobs.inScope(job, filter) && FakeJobs.retriesMatch(job, filter))
      .sort((left, right) => left.retriesLeft - right.retriesLeft || FakeJobs.byId(left, right))
  }

  static named(instance: FakeInstance, waits: readonly WaitState[]): WaitState[] {
    const { id } = instance.summary
    let index = 0
    return waits.map((wait) => {
      if (wait.kind !== "asyncContinuation") return wait
      const jobId = JobId(index === 0 ? `job-of-${id}` : `job-of-${id}-${String(index)}`)
      index += 1
      return { ...wait, jobId }
    })
  }

  private jobsOf(instance: FakeInstance): JobSummary[] {
    return FakeJobs.named(instance, instance.waitStates)
      .filter((wait): wait is NamedJobWait => wait.kind === "asyncContinuation")
      .map((wait) => this.jobOf(instance, wait))
  }

  private jobOf(instance: FakeInstance, wait: NamedJobWait): JobSummary {
    const { id, definition } = instance.summary
    const failure = this.state.incidents.find(({ incident }) => incident.id === wait.incidentId)
    return {
      id: wait.jobId,
      instanceId: id,
      definition,
      elementId: wait.elementId,
      retriesLeft: wait.retriesLeft ?? RETRIES_OF_A_JOB_NEVER_FAILED,
      ...(failure === undefined ? {} : { message: failure.incident.message }),
    }
  }

  private static inScope(job: JobSummary, filter: JobFilter): boolean {
    return (
      FakeJobs.inProcess(job.definition, filter) &&
      (filter.instanceId === undefined || job.instanceId === filter.instanceId) &&
      (filter.elementId === undefined || job.elementId === filter.elementId)
    )
  }

  private static inProcess(ref: DefinitionRef | undefined, filter: ProcessScope): boolean {
    const { bpmnProcessId, definitionId, tenantId } = filter
    return (
      (bpmnProcessId === undefined || ref?.bpmnProcessId === bpmnProcessId) &&
      (definitionId === undefined || ref?.id === definitionId) &&
      (tenantId === undefined || ref?.tenantId === tenantId)
    )
  }

  private static retriesMatch(job: JobSummary, filter: JobFilter): boolean {
    return filter.withoutRetries !== true || job.retriesLeft === 0
  }

  private static byId(left: JobSummary, right: JobSummary): number {
    if (left.id === right.id) {
      return 0
    }
    return left.id < right.id ? -1 : 1
  }
}
