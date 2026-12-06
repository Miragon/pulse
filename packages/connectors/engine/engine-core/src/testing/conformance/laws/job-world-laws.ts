import { BpmnProcessId, ElementId, type InstanceId } from "../../../model/ids.js"
import type { JobFilter } from "../../../model/queries.js"
import type { JobSummary } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { JOB_CASE, type JobConformanceCase, type JobHarness } from "../job-harness.js"
import { WORLD_JOB } from "../world/job-world.js"
import { JobScopes } from "./job-scopes.js"
import { PageWalk } from "./page-walk.js"

const INVOICE = BpmnProcessId(WORLD_JOB.process)
const SEND = ElementId(WORLD_JOB.elementId)
const PAGE_OF_THE_ENGINE = 1000

class JobWorldReads {
  static scopes(harness: JobHarness): readonly JobFilter[] {
    const { definitionId, instanceIds } = harness.jobWorld
    return [
      { instanceId: instanceIds["JOB-RETRIES-LEFT"] },
      { bpmnProcessId: INVOICE },
      { bpmnProcessId: INVOICE, tenantId: null },
      { definitionId },
      { elementId: SEND },
    ]
  }

  static ended(harness: JobHarness): readonly InstanceId[] {
    const { instanceIds } = harness.jobWorld
    return [instanceIds["JOB-COMPLETED"], instanceIds["JOB-CANCELED"]]
  }

  static async ensureListed(
    harness: JobHarness,
    filter: JobFilter,
    expected: readonly string[],
    law: string,
  ): Promise<void> {
    const what = `${law} (${JSON.stringify(filter)})`
    const found = await JobScopes.listed(harness.runtime, filter)
    Ensure.sameSet(
      found.map(({ id }) => id),
      expected,
      what,
    )
    const counted = await harness.runtime.countJobs(filter)
    Ensure.that(
      Ensure.describe(counted) === Ensure.describe({ count: expected.length }),
      what,
      `counted ${Ensure.describe(counted)}, expected ${String(expected.length)}`,
    )
  }

  static async engineWide(
    harness: JobHarness,
    filter: JobFilter,
    law: string,
  ): Promise<JobSummary[]> {
    const pages = await PageWalk.walk(
      (page) => harness.runtime.searchJobs(filter, page),
      PAGE_OF_THE_ENGINE,
    )
    Ensure.that(
      pages.at(-1)?.next === undefined,
      `${law} (${JSON.stringify(filter)})`,
      `the engine holds more jobs than ${String(pages.length)} pages of ${String(PAGE_OF_THE_ENGINE)}`,
    )
    return pages.flatMap(({ items }) => [...items])
  }

  static async retried(harness: JobHarness, law: string): Promise<JobSummary> {
    const instanceId = harness.jobWorld.instanceIds["JOB-RETRIES-LEFT"]
    const listed = await JobScopes.listed(harness.runtime, { instanceId })
    const job = Ensure.defined(listed[0], law, "the instance whose job has retries left lists none")
    const placed =
      job.instanceId === instanceId &&
      job.definition?.id === harness.jobWorld.definitionId &&
      job.elementId === SEND
    Ensure.that(
      listed.length === 1 && placed && job.retriesLeft > 0,
      law,
      `the instance whose job has retries left lists ${Ensure.describe(listed)}`,
    )
    return job
  }

  static async ensureCountedAsWalked(
    harness: JobHarness,
    filter: JobFilter,
    walked: readonly JobSummary[],
    law: string,
  ): Promise<void> {
    const counted = await harness.runtime.countJobs(filter)
    Ensure.that(
      Ensure.describe(counted) === Ensure.describe({ count: walked.length }),
      `${law} (${JSON.stringify(filter)})`,
      `the engine counted ${Ensure.describe(counted)}, its walk listed ${String(walked.length)}`,
    )
  }

  static ensureOrdered(jobs: readonly JobSummary[], law: string): void {
    const retries = jobs.map(({ retriesLeft }) => retriesLeft)
    const ordered = retries.every((left, index) => index === 0 || (retries[index - 1] ?? 0) <= left)
    Ensure.that(
      ordered,
      law,
      `the engine lists its jobs by retries left ${Ensure.describe(retries)}`,
    )
  }
}

const jobRetriesLeft: JobConformanceCase = {
  name: JOB_CASE.jobRetriesLeft,
  async run(harness) {
    const job = await JobWorldReads.retried(harness, this.name)
    for (const filter of JobWorldReads.scopes(harness)) {
      await JobWorldReads.ensureListed(harness, filter, [job.id], this.name)
      await JobWorldReads.ensureListed(harness, { ...filter, withoutRetries: true }, [], this.name)
    }
    const every = await JobWorldReads.engineWide(harness, {}, this.name)
    Ensure.that(
      every.some(({ id }) => id === job.id),
      this.name,
      "the engine's jobs miss it",
    )
    JobWorldReads.ensureOrdered(every, this.name)
    const without = await JobWorldReads.engineWide(harness, { withoutRetries: true }, this.name)
    const retried = without.filter(({ id, retriesLeft }) => id === job.id || retriesLeft > 0)
    Ensure.that(
      retried.length === 0,
      this.name,
      `the engine's jobs without retries hold ${Ensure.describe(retried)}`,
    )
    await JobWorldReads.ensureCountedAsWalked(harness, { withoutRetries: true }, without, this.name)
  },
}

const jobsEnded: JobConformanceCase = {
  name: JOB_CASE.jobsEnded,
  async run(harness) {
    const ended = JobWorldReads.ended(harness)
    for (const instanceId of ended) {
      await JobWorldReads.ensureListed(harness, { instanceId }, [], this.name)
      await JobWorldReads.ensureListed(harness, { instanceId, withoutRetries: true }, [], this.name)
    }
    const every = await JobWorldReads.engineWide(harness, {}, this.name)
    const without = await JobWorldReads.engineWide(harness, { withoutRetries: true }, this.name)
    const walks = [
      [{}, every],
      [{ withoutRetries: true }, without],
    ] as const
    for (const [filter, listed] of walks) {
      const stray = listed.filter(
        ({ instanceId }) => instanceId !== undefined && ended.includes(instanceId),
      )
      Ensure.that(
        stray.length === 0,
        `${this.name} (${JSON.stringify(filter)})`,
        `the engine lists ${Ensure.describe(stray)}`,
      )
    }
    await JobWorldReads.ensureCountedAsWalked(harness, {}, every, this.name)
  },
}

export const JOB_WORLD_LAWS: readonly JobConformanceCase[] = [jobRetriesLeft, jobsEnded]
