import { BpmnProcessId, ElementId, TenantId, type InstanceId } from "../../../model/ids.js"
import { IncidentCauses, type IncidentCause } from "../../../model/incident-causes.js"
import type { Incident } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { TENANT_CASE, type TenantConformanceCase, type TenantHarness } from "../tenant-harness.js"
import { WORLD_TENANT, WORLD_TENANT_INSTANCES } from "../world/tenant-world.js"
import { WORLD_ELEMENT, WORLD_PROCESS } from "../world/world.js"

const PAGE = { limit: 50 } as const
const LABEL = BpmnProcessId(WORLD_PROCESS.label)
const RENDER = ElementId(WORLD_ELEMENT.renderLabel)
const CHARGE = ElementId(WORLD_ELEMENT.chargePayment)
const NORTH = TenantId(WORLD_TENANT.north)
const SOUTH = TenantId(WORLD_TENANT.south)

interface CauseGroup {
  readonly bpmnProcessId: BpmnProcessId
  readonly tenantId: TenantId | null
  readonly key: string
  readonly incidents: number
}

class TenantCauses {
  static async ofOneFailure(harness: TenantHarness, law: string): Promise<Incident[]> {
    const { instanceIds } = harness.tenantWorld
    const failing: readonly InstanceId[] = WORLD_TENANT_INSTANCES.map(
      ({ businessKey }) => instanceIds[businessKey],
    )
    const listed = await harness.runtime.searchIncidents({ bpmnProcessId: LABEL }, PAGE)
    const incidents = listed.items.filter(({ instanceId }) => failing.includes(instanceId))
    Ensure.sameSet(
      incidents.map(({ instanceId }) => instanceId),
      failing,
      law,
    )
    return incidents
  }

  static async ofTheCharge(harness: TenantHarness, law: string): Promise<IncidentCause> {
    const charged = harness.world.instanceIds["ORD-1002"]
    const listed = await harness.runtime.searchIncidents({ instanceId: charged }, PAGE)
    const [incident] = listed.items
    Ensure.that(
      listed.items.length === 1 && incident !== undefined,
      law,
      `ORD-1002 has ${listed.items.length} open incidents`,
    )
    return IncidentCauses.of(incident)
  }

  static groupsOf(incidents: readonly Incident[]): CauseGroup[] {
    const groups = new Map<string, CauseGroup>()
    for (const incident of incidents) {
      const { bpmnProcessId, tenantId } = incident.definition
      const { key } = IncidentCauses.of(incident)
      const id = JSON.stringify([bpmnProcessId, tenantId, key])
      const counted = groups.get(id)?.incidents ?? 0
      groups.set(id, { bpmnProcessId, tenantId, key, incidents: counted + 1 })
    }
    return [...groups.values()].toSorted((left, right) =>
      (left.tenantId ?? "").localeCompare(right.tenantId ?? ""),
    )
  }
}

const tenantCauses: TenantConformanceCase = {
  name: TENANT_CASE.tenantCauses,
  async run(harness) {
    const incidents = await TenantCauses.ofOneFailure(harness, this.name)
    const causes = incidents.map((incident) => IncidentCauses.of(incident))
    const keys = [...new Set(causes.map(({ key }) => key))]
    const [key] = keys
    Ensure.that(
      keys.length === 1 && key !== undefined,
      this.name,
      `${LABEL}'s incidents in its tenants have the causes ${Ensure.describe(keys)}`,
    )
    Ensure.that(
      causes.every(({ elementId }) => elementId === RENDER),
      this.name,
      `${LABEL}'s cause ${Ensure.describe(key)} names no element ${RENDER}`,
    )
    const charge = await TenantCauses.ofTheCharge(harness, this.name)
    Ensure.that(
      charge.key !== key,
      this.name,
      `the failure at ${CHARGE} has ${LABEL}'s cause ${Ensure.describe(key)}`,
    )
    const actual = Ensure.describe(TenantCauses.groupsOf(incidents))
    const expected = Ensure.describe([
      { bpmnProcessId: LABEL, tenantId: NORTH, key, incidents: 1 },
      { bpmnProcessId: LABEL, tenantId: SOUTH, key, incidents: 2 },
    ])
    Ensure.that(actual === expected, this.name, `grouped ${actual}, expected ${expected}`)
  },
}

export const TENANT_CAUSE_LAWS: readonly TenantConformanceCase[] = [tenantCauses]
