import { BpmnProcessId } from "../../../model/ids.js"
import type { InstanceFilter } from "../../../model/queries.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { InstanceReads } from "./instance-reads.js"
import { PageWalk } from "./page-walk.js"
import { WORLD_PROCESS } from "../world/world.js"

const ORDER = BpmnProcessId(WORLD_PROCESS.order)
const ONE_PER_PAGE = 1
const PAGE = { limit: 50 } as const

const PAGED_IN_A_PROCESS_AND_WITH_AN_INCIDENT_IN_THE_WHOLE_ENGINE: readonly InstanceFilter[] = [
  { bpmnProcessId: ORDER, withIncident: false },
  { bpmnProcessId: ORDER, withIncident: true },
  { withIncident: true },
]

const instancesPagesFull: ConformanceCase = {
  name: CASE.instancesPagesFull,
  async run(harness) {
    for (const filter of PAGED_IN_A_PROCESS_AND_WITH_AN_INCIDENT_IN_THE_WHOLE_ENGINE) {
      const law = `${this.name} (${JSON.stringify(filter)})`
      const pages = await PageWalk.pages(
        (page) => harness.runtime.searchInstances(filter, page),
        ONE_PER_PAGE,
      )
      PageWalk.ensureFull(pages, ONE_PER_PAGE, law)
      const whole = await InstanceReads.search(harness, filter)
      Ensure.sameSet(
        pages.flat().map((instance) => instance.id),
        whole.map((instance) => instance.id),
        law,
      )
    }
  },
}

const instancesListedWhole: ConformanceCase = {
  name: CASE.instancesListedWhole,
  async run(harness) {
    for (const filter of InstanceReads.scopedFilters(harness)) {
      const page = await harness.runtime.searchInstances(filter, PAGE)
      Ensure.that(
        page.part !== true,
        `${this.name} (${JSON.stringify(filter)})`,
        "its first page names itself a part",
      )
    }
    for (const filter of PAGED_IN_A_PROCESS_AND_WITH_AN_INCIDENT_IN_THE_WHOLE_ENGINE) {
      const pages = await PageWalk.walk(
        (page) => harness.runtime.searchInstances(filter, page),
        ONE_PER_PAGE,
      )
      const parts = pages.flatMap((page, index) => (page.part === true ? [index + 1] : []))
      Ensure.that(
        parts.length === 0,
        `${this.name} (${JSON.stringify(filter)})`,
        `page ${parts.join(", ")} of ${pages.length} names itself a part`,
      )
    }
  },
}

const incidentsPaging: ConformanceCase = {
  name: CASE.incidentsPaging,
  async run(harness) {
    const pages = await PageWalk.pages(
      (page) => harness.runtime.searchIncidents({}, page),
      ONE_PER_PAGE,
    )
    PageWalk.ensureFull(pages, ONE_PER_PAGE, this.name)
    const whole = await harness.runtime.searchIncidents({}, PAGE)
    Ensure.sameSet(
      pages.flat().map((incident) => incident.id),
      whole.items.map((incident) => incident.id),
      this.name,
    )
  },
}

export const INSTANCE_PAGE_LAWS: readonly ConformanceCase[] = [
  instancesPagesFull,
  instancesListedWhole,
]

export const PAGE_LAWS: readonly ConformanceCase[] = [...INSTANCE_PAGE_LAWS, incidentsPaging]
