import { BpmnProcessId, ElementId, type DefinitionId } from "../../../model/ids.js"
import type { Incident } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { PageWalk } from "./page-walk.js"
import { WORLD_ELEMENT, WORLD_PROCESS } from "../world/world.js"

const PAGE = { limit: 50 } as const
const ONE_PER_PAGE = 1

const incidentsRootOnly: ConformanceCase = {
  name: CASE.incidentsRootOnly,
  async run(harness) {
    const page = await harness.runtime.searchIncidents({}, PAGE)
    Ensure.sameSet(
      page.items.map((incident) => incident.elementId),
      [ElementId(WORLD_ELEMENT.chargePayment), ElementId(WORLD_ELEMENT.renderLabel)],
      this.name,
    )
  },
}

const incidentsFiltered: ConformanceCase = {
  name: CASE.incidentsFiltered,
  async run(harness) {
    const byProcess = await harness.runtime.searchIncidents(
      { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.order) },
      PAGE,
    )
    Ensure.sameSet(
      byProcess.items.map((incident) => incident.elementId),
      [ElementId(WORLD_ELEMENT.chargePayment)],
      this.name,
    )
    const byInstance = await harness.runtime.searchIncidents(
      { instanceId: harness.world.instanceIds["ORD-1002"] },
      PAGE,
    )
    Ensure.that(byInstance.items.length === 1, this.name, `by instance: ${byInstance.items.length}`)
  },
}

interface ExpectedVersion {
  readonly definitionId: DefinitionId
  readonly bpmnProcessId: string
  readonly version: number
}

class IncidentChecks {
  static ensureNamesVersion(
    incident: Incident | undefined,
    expected: ExpectedVersion,
    law: string,
  ): void {
    const definition = Ensure.defined(
      incident,
      law,
      `no incident of ${expected.bpmnProcessId}`,
    ).definition
    Ensure.that(
      definition.id === expected.definitionId &&
        definition.bpmnProcessId === BpmnProcessId(expected.bpmnProcessId) &&
        definition.tenantId === null &&
        definition.version === expected.version,
      law,
      `expected ${Ensure.describe(expected)}, got ${Ensure.describe(definition)}`,
    )
  }

  static ensureNewestFirst(incidents: readonly Incident[], law: string, read: string): void {
    const times = incidents.map((incident) => Date.parse(incident.createdAt))
    Ensure.that(
      times.every((at, index) => index === 0 || at <= (times[index - 1] ?? Number.NaN)),
      law,
      `${read} created ${Ensure.describe(incidents.map((incident) => incident.createdAt))}`,
    )
  }
}

const incidentsNameTheirVersion: ConformanceCase = {
  name: CASE.incidentsNameTheirVersion,
  async run(harness) {
    const { definitionIds, instanceIds } = harness.world
    const order = {
      definitionId: definitionIds["order@1"],
      bpmnProcessId: WORLD_PROCESS.order,
      version: 1,
    }
    const label = {
      definitionId: definitionIds["label@1"],
      bpmnProcessId: WORLD_PROCESS.label,
      version: 1,
    }
    const listed = (await harness.runtime.searchIncidents({}, PAGE)).items
    const at = (elementId: string) =>
      listed.find((incident) => incident.elementId === ElementId(elementId))
    IncidentChecks.ensureNamesVersion(at(WORLD_ELEMENT.chargePayment), order, this.name)
    IncidentChecks.ensureNamesVersion(at(WORLD_ELEMENT.renderLabel), label, this.name)
    const failed = await harness.runtime.getInstanceDetail(instanceIds["ORD-1002"])
    IncidentChecks.ensureNamesVersion(failed?.incidents[0], order, this.name)
    const caller = await harness.runtime.getInstanceDetail(instanceIds["DSP-3001"])
    IncidentChecks.ensureNamesVersion(caller?.incidents[0], label, this.name)
  },
}

const incidentsNewestFirst: ConformanceCase = {
  name: CASE.incidentsNewestFirst,
  async run(harness) {
    const first = (await harness.runtime.searchIncidents({}, PAGE)).items
    const second = (await harness.runtime.searchIncidents({}, PAGE)).items
    IncidentChecks.ensureNewestFirst(first, this.name, "a page of 50")
    Ensure.that(
      Ensure.describe(first.map((incident) => incident.id)) ===
        Ensure.describe(second.map((incident) => incident.id)),
      this.name,
      "two reads returned another order",
    )
    const pages = await PageWalk.pages(
      (page) => harness.runtime.searchIncidents({}, page),
      ONE_PER_PAGE,
    )
    IncidentChecks.ensureNewestFirst(pages.flat(), this.name, "pages of one")
  },
}

const incidentDetailsComplete: ConformanceCase = {
  name: CASE.incidentDetailsComplete,
  async run(harness) {
    const page = await harness.runtime.searchIncidents(
      { instanceId: harness.world.instanceIds["ORD-1002"] },
      PAGE,
    )
    const incident = Ensure.defined(page.items[0], this.name, "no incident of ORD-1002")
    const details = Ensure.defined(
      await harness.runtime.getIncidentDetails(incident.id),
      this.name,
      "no details for the failed task",
    )
    Ensure.that(details.text.trim() !== "", this.name, "the details are blank")
    Ensure.that(!details.truncated, this.name, "full details must never be truncated")
    const unknown = await harness.runtime.getIncidentDetails(harness.world.unknown.incidentId)
    Ensure.that(unknown === undefined, this.name, "an unknown incident must be undefined")
  },
}

const incidentDetailsNameRootCause: ConformanceCase = {
  name: CASE.incidentDetailsNameRootCause,
  async run(harness) {
    const page = await harness.runtime.searchIncidents(
      { instanceId: harness.world.instanceIds["ORD-1002"] },
      PAGE,
    )
    const incident = Ensure.defined(page.items[0], this.name, "no incident of ORD-1002")
    const details = Ensure.defined(
      await harness.runtime.getIncidentDetails(incident.id),
      this.name,
      "no details for the failed task",
    )
    const cause = details.rootCause ?? ""
    Ensure.that(cause.trim() !== "" && !/[\r\n]/.test(cause), this.name, `root cause "${cause}"`)
    const lines = details.text.split(/\r\n|[\n\r]/).length
    const line = details.rootCauseLine ?? 0
    Ensure.that(
      Number.isInteger(line) && line >= 0 && line < lines,
      this.name,
      `root cause line ${line} of ${lines}`,
    )
  },
}

const incidentsShareTheirType: ConformanceCase = {
  name: CASE.incidentsShareTheirType,
  async run(harness) {
    const listed = (await harness.runtime.searchIncidents({}, PAGE)).items
    Ensure.sameSet(
      listed.map((incident) => incident.elementId),
      [ElementId(WORLD_ELEMENT.chargePayment), ElementId(WORLD_ELEMENT.renderLabel)],
      this.name,
    )
    const types = [...new Set(listed.map((incident) => incident.type))]
    Ensure.that(
      types.length === 1 && types.every((type) => type.trim() !== ""),
      this.name,
      `the world's incidents are of the types ${Ensure.describe(types)}`,
    )
  },
}

export const INCIDENT_LAWS: readonly ConformanceCase[] = [
  incidentsRootOnly,
  incidentsFiltered,
  incidentsNameTheirVersion,
  incidentsNewestFirst,
  incidentDetailsComplete,
  incidentDetailsNameRootCause,
  incidentsShareTheirType,
]
