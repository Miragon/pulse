import type { ElementId, InstanceId, JobId } from "../../../model/ids.js"
import type { InstanceDetail, WaitState } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { WORLD_INSTANCES } from "../world/world.js"

const PAGE = { limit: 50 } as const

interface JobPlace {
  readonly id: JobId
  readonly elementId: ElementId | undefined
}

class JobPlaces {
  static async listed(harness: ConformanceHarness, instanceId: InstanceId): Promise<JobPlace[]> {
    const { items } = await harness.runtime.searchJobs({ instanceId }, PAGE)
    return items.map(({ id, elementId }) => ({ id, elementId }))
  }

  static named(
    { waitStates }: InstanceDetail,
    instanceId: InstanceId,
    listed: readonly JobPlace[],
  ): JobPlace[] {
    return waitStates
      .filter((wait) => wait.instanceId === instanceId)
      .flatMap((wait) => {
        const id = JobPlaces.jobOf(wait, listed)
        return id === undefined ? [] : [{ id, elementId: wait.elementId }]
      })
  }

  static ensureSame(named: readonly JobPlace[], listed: readonly JobPlace[], law: string): void {
    Ensure.sameSet(
      named.map(({ id }) => id),
      listed.map(({ id }) => id),
      law,
    )
    const placed = listed.filter(({ elementId }) => elementId !== undefined)
    const ofPlaced = named.filter(({ id }) => placed.some((job) => job.id === id))
    Ensure.sameSet(JobPlaces.described(ofPlaced), JobPlaces.described(placed), law)
  }

  private static jobOf(wait: WaitState, listed: readonly JobPlace[]): JobId | undefined {
    if (wait.kind === "userTask") {
      return listed.find(({ id }) => String(id) === String(wait.taskId))?.id
    }
    return "jobId" in wait ? wait.jobId : undefined
  }

  private static described(places: readonly JobPlace[]): string[] {
    return places.map(({ id, elementId }) => Ensure.describe({ id, elementId }))
  }
}

const detailWaitNamesItsJob: ConformanceCase = {
  name: CASE.detailWaitNamesItsJob,
  async run(harness) {
    for (const { businessKey } of WORLD_INSTANCES) {
      const law = `${this.name} (${businessKey})`
      const own = harness.world.instanceIds[businessKey]
      const found = await harness.runtime.getInstanceDetail(own)
      const detail = Ensure.defined(found, this.name, `no detail for ${own}`)
      for (const id of [own, ...detail.calledInstances.map((called) => called.id)]) {
        const listed = await JobPlaces.listed(harness, id)
        JobPlaces.ensureSame(JobPlaces.named(detail, id, listed), listed, law)
      }
    }
  },
}

export const DETAIL_JOB_LAWS: readonly ConformanceCase[] = [detailWaitNamesItsJob]
