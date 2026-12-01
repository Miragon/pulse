import type { IncidentFilter } from "../../../model/queries.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import {
  CALL,
  CHARGE,
  DISPATCH,
  IncidentScopes,
  NO_SUCH_TYPE,
  ORDER,
  RENDER,
  REVIEW,
  A_CLUSTER_WORD_NO_INCIDENT_HAS,
} from "./incident-scopes.js"
import { PageWalk } from "./page-walk.js"
import { WindowInstants } from "./window-instants.js"

const ONE_PER_PAGE = 1

class Canonical {
  static of(value: unknown): string {
    return JSON.stringify(Canonical.sorted(value))
  }

  private static sorted(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => Canonical.sorted(item))
    }
    if (value === null || typeof value !== "object") {
      return value
    }
    const entries = Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1))
    return Object.fromEntries(entries.map(([key, item]) => [key, Canonical.sorted(item)]))
  }
}

const incidentsByElement: ConformanceCase = {
  name: CASE.incidentsByElement,
  async run(harness) {
    const every = await IncidentScopes.listed(harness)
    for (const elementId of [CHARGE, RENDER]) {
      Ensure.that(
        every.some((incident) => incident.elementId === elementId),
        this.name,
        `the world lists no incident at ${elementId}`,
      )
    }
    const { definitionIds, instanceIds } = harness.world
    await IncidentScopes.ensureListed(
      harness,
      [
        { elementId: CHARGE },
        { elementId: RENDER },
        { elementId: CALL },
        { elementId: REVIEW },
        { bpmnProcessId: ORDER, elementId: CHARGE },
        { bpmnProcessId: ORDER, elementId: RENDER },
        { bpmnProcessId: DISPATCH, elementId: CALL },
        { definitionId: definitionIds["dispatch@1"], elementId: CALL },
        { instanceId: instanceIds["DSP-3001"], elementId: CALL },
        { instanceId: instanceIds["ORD-1002"], elementId: CHARGE },
        { instanceId: instanceIds["ORD-1002"], elementId: RENDER },
      ],
      this.name,
    )
  },
}

const incidentsByType: ConformanceCase = {
  name: CASE.incidentsByType,
  async run(harness) {
    const type = await IncidentScopes.typeOfTheWorld(harness, this.name)
    await IncidentScopes.ensureListed(
      harness,
      [
        { type },
        { type, bpmnProcessId: ORDER },
        { type, elementId: RENDER },
        { type, instanceId: harness.world.instanceIds["ORD-1002"] },
        { type: NO_SUCH_TYPE },
        { type: NO_SUCH_TYPE, bpmnProcessId: ORDER },
        { type: A_CLUSTER_WORD_NO_INCIDENT_HAS },
        { type: A_CLUSTER_WORD_NO_INCIDENT_HAS, bpmnProcessId: ORDER },
      ],
      this.name,
    )
  },
}

const incidentsCounted: ConformanceCase = {
  name: CASE.incidentsCounted,
  async run(harness) {
    const type = await IncidentScopes.typeOfTheWorld(harness, this.name)
    const every = await IncidentScopes.listed(harness)
    const raised = WindowInstants.of(
      every.map((incident) => incident.createdAt),
      this.name,
      "incident",
    )
    const windows: readonly IncidentFilter[] = [
      {
        createdAfter: WindowInstants.earlier(raised.first),
        createdBefore: WindowInstants.later(raised.last),
      },
      { createdBefore: raised.first },
    ]
    for (const filter of [...IncidentScopes.everyField(harness, type), ...windows]) {
      const walked = await PageWalk.pages(
        (page) => harness.runtime.searchIncidents(filter, page),
        ONE_PER_PAGE,
      )
      const counted = await harness.runtime.countIncidents(filter)
      Ensure.that(
        counted.count === walked.flat().length && counted.atLeast !== true,
        `${this.name} (${JSON.stringify(filter)})`,
        `counted ${Ensure.describe(counted)}, the search walked ${walked.flat().length}`,
      )
    }
  },
}

const incidentById: ConformanceCase = {
  name: CASE.incidentById,
  async run(harness) {
    const every = await IncidentScopes.listed(harness)
    Ensure.that(every.length > 0, this.name, "the world lists no incident")
    for (const listed of every) {
      const found = await harness.runtime.getIncident(listed.id)
      Ensure.that(
        found !== undefined && Canonical.of(found) === Canonical.of(listed),
        this.name,
        `${listed.id}: listed ${Canonical.of(listed)}, by its id ${Ensure.describe(found)}`,
      )
    }
    const unknown = await harness.runtime.getIncident(harness.world.unknown.incidentId)
    Ensure.that(unknown === undefined, this.name, "an unknown incident must be undefined")
  },
}

export const INCIDENT_FILTER_LAWS: readonly ConformanceCase[] = [
  incidentsByElement,
  incidentsByType,
  incidentsCounted,
  incidentById,
]
