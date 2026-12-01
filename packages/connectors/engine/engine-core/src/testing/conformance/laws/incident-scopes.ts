import { BpmnProcessId, ElementId } from "../../../model/ids.js"
import type { IncidentFilter } from "../../../model/queries.js"
import type { Incident } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { WORLD_CALL, WORLD_ELEMENT, WORLD_PROCESS } from "../world/world.js"

const PAGE = { limit: 50 } as const

export const NO_SUCH_TYPE = "pulse-no-such-incident-type"

export const A_CLUSTER_WORD_NO_INCIDENT_HAS = "IO_MAPPING_ERROR"

export const ORDER = BpmnProcessId(WORLD_PROCESS.order)
export const DISPATCH = BpmnProcessId(WORLD_PROCESS.dispatch)
export const CHARGE = ElementId(WORLD_ELEMENT.chargePayment)
export const RENDER = ElementId(WORLD_ELEMENT.renderLabel)
export const CALL = ElementId(WORLD_CALL.elementId)
export const REVIEW = ElementId(WORLD_ELEMENT.reviewOrder)

export class IncidentScopes {
  static async listed(
    harness: ConformanceHarness,
    filter: IncidentFilter = {},
  ): Promise<readonly Incident[]> {
    return (await harness.runtime.searchIncidents(filter, PAGE)).items
  }

  static async typeOfTheWorld(harness: ConformanceHarness, law: string): Promise<string> {
    const listed = await IncidentScopes.listed(harness)
    const type = Ensure.defined(listed[0]?.type, law, "the world lists no incident")
    Ensure.that(
      type !== A_CLUSTER_WORD_NO_INCIDENT_HAS,
      law,
      `the world's incidents are of ${A_CLUSTER_WORD_NO_INCIDENT_HAS}`,
    )
    return type
  }

  static holds(incident: Incident, filter: IncidentFilter): boolean {
    const { bpmnProcessId, definitionId, instanceId, elementId, type } = filter
    return (
      (bpmnProcessId === undefined || incident.definition.bpmnProcessId === bpmnProcessId) &&
      (definitionId === undefined || incident.definition.id === definitionId) &&
      (instanceId === undefined || incident.instanceId === instanceId) &&
      (elementId === undefined || incident.elementId === elementId) &&
      (type === undefined || incident.type === type)
    )
  }

  static async ensureListed(
    harness: ConformanceHarness,
    filters: readonly IncidentFilter[],
    law: string,
  ): Promise<void> {
    const every = await IncidentScopes.listed(harness)
    for (const filter of filters) {
      const found = await IncidentScopes.listed(harness, filter)
      Ensure.sameSet(
        found.map((incident) => incident.id),
        every.filter((incident) => IncidentScopes.holds(incident, filter)).map(({ id }) => id),
        `${law} (${JSON.stringify(filter)})`,
      )
    }
  }

  static everyField(harness: ConformanceHarness, type: string): readonly IncidentFilter[] {
    const { definitionIds, instanceIds } = harness.world
    return [
      {},
      { bpmnProcessId: ORDER },
      { bpmnProcessId: DISPATCH },
      { definitionId: definitionIds["order@1"] },
      { definitionId: definitionIds["dispatch@1"] },
      { instanceId: instanceIds["ORD-1002"] },
      { instanceId: instanceIds["DSP-3001"] },
      { elementId: CHARGE },
      { elementId: CALL },
      { type },
      { type: NO_SUCH_TYPE },
      { type: A_CLUSTER_WORD_NO_INCIDENT_HAS },
      { elementId: RENDER, type },
    ]
  }
}
