import { BpmnProcessId, type InstanceId } from "../../../model/ids.js"
import type { JobFilter } from "../../../model/queries.js"
import type { JobSummary } from "../../../model/read-models.js"
import type { ProcessRuntime } from "../../../ports/process-runtime.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { WORLD_PROCESS } from "../world/world.js"
import { CALL, CHARGE, DISPATCH, ORDER, RENDER, REVIEW } from "./incident-scopes.js"
import { PageWalk } from "./page-walk.js"

const PAGE = { limit: 50 } as const
const ONE_PER_PAGE = 1
const DIGITS = /^\d+$/

export const LABEL = BpmnProcessId(WORLD_PROCESS.label)

export type JobExpectation = readonly [JobFilter, readonly InstanceId[]]

export interface WorldJobs {
  readonly order: InstanceId
  readonly called: InstanceId
}

export class JobScopes {
  static async listed(runtime: ProcessRuntime, filter: JobFilter): Promise<readonly JobSummary[]> {
    return (await runtime.searchJobs(filter, PAGE)).items
  }

  static instancesOf(jobs: readonly JobSummary[]): string[] {
    return jobs.map(({ instanceId }) => instanceId ?? "no instance")
  }

  static async ofTheWorld(harness: ConformanceHarness, law: string): Promise<WorldJobs> {
    const label = harness.world.definitionIds["label@1"]
    const runs = (await harness.runtime.searchInstances({ definitionId: label }, PAGE)).items
    const called = Ensure.defined(runs[0]?.id, law, "label@1 runs no instance")
    Ensure.that(runs.length === 1, law, `label@1 runs ${String(runs.length)} instances, not 1`)
    return { order: harness.world.instanceIds["ORD-1002"], called }
  }

  static everyScope(harness: ConformanceHarness, jobs: WorldJobs): readonly JobExpectation[] {
    const { definitionIds, instanceIds } = harness.world
    return [
      [{}, [jobs.order, jobs.called]],
      [{ bpmnProcessId: ORDER }, [jobs.order]],
      [{ bpmnProcessId: ORDER, tenantId: null }, [jobs.order]],
      [{ bpmnProcessId: LABEL }, [jobs.called]],
      [{ bpmnProcessId: DISPATCH }, []],
      [{ definitionId: definitionIds["order@1"] }, [jobs.order]],
      [{ definitionId: definitionIds["order@2"] }, []],
      [{ definitionId: definitionIds["label@1"] }, [jobs.called]],
      [{ definitionId: definitionIds["dispatch@1"] }, []],
      [{ elementId: CHARGE }, [jobs.order]],
      [{ elementId: RENDER }, [jobs.called]],
      [{ elementId: CALL }, []],
      [{ elementId: REVIEW }, []],
      [{ bpmnProcessId: ORDER, elementId: RENDER }, []],
      [{ instanceId: instanceIds["ORD-1002"] }, [jobs.order]],
      [{ instanceId: jobs.called }, [jobs.called]],
      [{ instanceId: instanceIds["DSP-3001"] }, []],
      [{ instanceId: instanceIds["ORD-1001"] }, []],
    ]
  }

  static withAndWithoutRetries(expectations: readonly JobExpectation[]): JobExpectation[] {
    return expectations.flatMap(([filter, expected]) => [
      [filter, expected],
      [{ ...filter, withoutRetries: true }, expected],
    ])
  }

  static async ensureCounted(
    runtime: ProcessRuntime,
    filter: JobFilter,
    law: string,
  ): Promise<void> {
    const what = `${law} (${JSON.stringify(filter)})`
    const pages = await PageWalk.pages((page) => runtime.searchJobs(filter, page), ONE_PER_PAGE)
    PageWalk.ensureFull(pages, ONE_PER_PAGE, what)
    JobScopes.ensureTiesById(pages.flat(), what)
    const walked = pages.flat().map(({ id }) => id)
    const whole = (await JobScopes.listed(runtime, filter)).map(({ id }) => id)
    Ensure.that(
      JSON.stringify(walked) === JSON.stringify(whole),
      what,
      `pages of one walked ${JSON.stringify(walked)}, one page lists ${JSON.stringify(whole)}`,
    )
    const counted = await runtime.countJobs(filter)
    Ensure.that(
      counted.count === walked.length && counted.atLeast !== true,
      what,
      `counted ${Ensure.describe(counted)}, the search walked ${walked.length}`,
    )
  }

  static ensureTiesById(jobs: readonly JobSummary[], what: string): void {
    const unordered = jobs.flatMap((job, index) => {
      const before = jobs[index - 1]
      const tied = before?.retriesLeft === job.retriesLeft
      return tied && !JobScopes.mayComeFirst(before.id, job.id) ? [[before.id, job.id]] : []
    })
    Ensure.that(
      unordered.length === 0,
      what,
      `jobs of equal retries come by id, but ${Ensure.describe(unordered)} do not`,
    )
  }

  static mayComeFirst(left: string, right: string): boolean {
    return JobScopes.numbersOfDifferentLengths(left, right) || left < right
  }

  private static numbersOfDifferentLengths(left: string, right: string): boolean {
    return DIGITS.test(left) && DIGITS.test(right) && left.length !== right.length
  }
}
