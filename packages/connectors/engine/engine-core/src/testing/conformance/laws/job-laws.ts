import type { BpmnProcessId, DefinitionId } from "../../../model/ids.js"
import type { JobSummary } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import { CHARGE, ORDER, RENDER } from "./incident-scopes.js"
import { JobScopes, LABEL } from "./job-scopes.js"

class JobPlaces {
  static of(job: JobSummary) {
    const { definition } = job
    return {
      instanceId: job.instanceId,
      definition: definition && {
        id: definition.id,
        bpmnProcessId: definition.bpmnProcessId,
        tenantId: definition.tenantId,
        version: definition.version,
      },
      elementId: job.elementId,
      retriesLeft: job.retriesLeft,
    }
  }

  static byInstance<Place extends { readonly instanceId: string | undefined }>(
    places: Place[],
  ): Place[] {
    return places.sort((left, right) =>
      (left.instanceId ?? "").localeCompare(right.instanceId ?? ""),
    )
  }
}

const jobsWithoutRetries: ConformanceCase = {
  name: CASE.jobsWithoutRetries,
  async run(harness) {
    const jobs = await JobScopes.ofTheWorld(harness, this.name)
    const scopes = JobScopes.withAndWithoutRetries(JobScopes.everyScope(harness, jobs))
    for (const [filter, expected] of scopes) {
      const found = await JobScopes.listed(harness.runtime, filter)
      Ensure.sameSet(
        JobScopes.instancesOf(found),
        expected,
        `${this.name} (${JSON.stringify(filter)})`,
      )
    }
  },
}

const jobsNameTheirPlace: ConformanceCase = {
  name: CASE.jobsNameTheirPlace,
  async run(harness) {
    const jobs = await JobScopes.ofTheWorld(harness, this.name)
    const { definitionIds } = harness.world
    const listed = await JobScopes.listed(harness.runtime, { withoutRetries: true })
    const version = (id: DefinitionId, bpmnProcessId: BpmnProcessId) => ({
      id,
      bpmnProcessId,
      tenantId: null,
      version: 1,
    })
    const expected = [
      {
        instanceId: jobs.order,
        definition: version(definitionIds["order@1"], ORDER),
        elementId: CHARGE,
        retriesLeft: 0,
      },
      {
        instanceId: jobs.called,
        definition: version(definitionIds["label@1"], LABEL),
        elementId: RENDER,
        retriesLeft: 0,
      },
    ]
    const actual = Ensure.describe(JobPlaces.byInstance(listed.map((job) => JobPlaces.of(job))))
    const wanted = Ensure.describe(JobPlaces.byInstance(expected))
    Ensure.that(actual === wanted, this.name, `expected ${wanted}, got ${actual}`)
  },
}

const jobsCounted: ConformanceCase = {
  name: CASE.jobsCounted,
  async run(harness) {
    const jobs = await JobScopes.ofTheWorld(harness, this.name)
    const scopes = JobScopes.withAndWithoutRetries(JobScopes.everyScope(harness, jobs))
    for (const [filter] of scopes) {
      await JobScopes.ensureCounted(harness.runtime, filter, this.name)
    }
  },
}

export const JOB_LAWS: readonly ConformanceCase[] = [
  jobsWithoutRetries,
  jobsNameTheirPlace,
  jobsCounted,
]
