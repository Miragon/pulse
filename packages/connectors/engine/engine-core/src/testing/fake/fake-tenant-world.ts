import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "../../model/ids.js"
import type { DefinitionRef, Variable } from "../../model/read-models.js"
import type { SeededTenantWorld } from "../conformance/tenant-harness.js"
import { CLAIM_DIAGRAM } from "../conformance/world/claim-diagram.js"
import {
  WORLD_TENANT,
  WORLD_TENANT_CLAIM,
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  WORLD_TENANT_WAITING,
  type TenantDeploymentAlias,
  type TenantInstanceAlias,
  type WorldTenantDeployment,
  type WorldTenantInstance,
} from "../conformance/world/tenant-world.js"
import type { FakeDefinition, FakeIncident, FakeInstance } from "./fake-engine-state.js"
import { FakeWorldSimulation, type Simulated } from "./fake-world-simulation.js"
import { FakeWorldValues } from "./fake-world-values.js"

const STARTED_AT = IsoTimestamp("2026-10-21T08:00:00Z")
const CLAIM_RECEIVED_AT = IsoTimestamp("2026-10-21T08:00:01Z")
const CHECK = ElementId(WORLD_TENANT_CLAIM.elementId)
const ASSIGNEE_OF_EACH_DIALECTS_CLAIM = "demo"

export interface FakeTenantWorldRun {
  readonly definitions: readonly FakeDefinition[]
  readonly instances: readonly FakeInstance[]
  readonly incidents: readonly FakeIncident[]
  readonly tenantWorld: SeededTenantWorld
}

export class FakeTenantWorld {
  static simulated(): FakeTenantWorldRun {
    const deployed = WORLD_TENANT_DEPLOYMENTS.map((deployment) => ({
      alias: deployment.alias,
      definition: FakeTenantWorld.definitionOf(deployment),
    }))
    const refs = new Map(deployed.map(({ alias, definition }) => [alias, definition.ref]))
    const simulation = new FakeWorldSimulation()
    const failing = WORLD_TENANT_INSTANCES.flatMap((instance) => {
      const ref = refs.get(instance.deployment)
      return ref === undefined ? [] : [simulation.simulateTenantLabel(instance, ref)]
    })
    const waiting = WORLD_TENANT_WAITING.flatMap((instance) => {
      const ref = refs.get(instance.deployment)
      return ref === undefined ? [] : [FakeTenantWorld.claimRun(instance, ref)]
    })
    const runs: Simulated[] = [...failing, ...waiting]
    const definitionIds = Object.fromEntries(
      deployed.map(({ alias, definition }) => [alias, definition.ref.id]),
    ) as Record<TenantDeploymentAlias, DefinitionId>
    const instanceIds = Object.fromEntries(
      [...WORLD_TENANT_INSTANCES, ...WORLD_TENANT_WAITING].map(({ businessKey }) => [
        businessKey,
        InstanceId(`fake-${businessKey}`),
      ]),
    ) as Record<TenantInstanceAlias, InstanceId>
    return {
      definitions: deployed.map(({ definition }) => definition),
      instances: runs.flatMap((run) => run.instances),
      incidents: runs.flatMap((run) => run.incidents),
      tenantWorld: { definitionIds, instanceIds },
    }
  }

  private static definitionOf(deployment: WorldTenantDeployment): FakeDefinition {
    const { process, tenant, version } = deployment
    if (process !== "claim") {
      return FakeWorldSimulation.tenantDefinitionOf({ process, tenant, version })
    }
    const tenantId = WORLD_TENANT[tenant]
    return {
      ref: {
        id: DefinitionId(`${tenantId}:${WORLD_TENANT_CLAIM.process}:${String(version)}`),
        bpmnProcessId: BpmnProcessId(WORLD_TENANT_CLAIM.process),
        tenantId: TenantId(tenantId),
        version,
        name: "Handle claim",
      },
      xml: CLAIM_DIAGRAM,
      calls: [],
    }
  }

  private static claimRun(instance: WorldTenantInstance, definition: DefinitionRef): Simulated {
    const id = InstanceId(`fake-${instance.businessKey}`)
    const variables: Variable[] = Object.entries(instance.variables).map(([name, value]) => ({
      name,
      scope: { kind: "instance" },
      truncated: false,
      ...FakeWorldValues.of(value),
    }))
    const run: FakeInstance = {
      summary: {
        id,
        definition,
        state: "running",
        hasIncident: false,
        businessKey: instance.businessKey,
        startedAt: STARTED_AT,
      },
      activeElementIds: [CHECK],
      waitStates: [
        {
          kind: "userTask",
          instanceId: id,
          elementId: CHECK,
          assignee: ASSIGNEE_OF_EACH_DIALECTS_CLAIM,
        },
      ],
      variables,
      path: [
        {
          elementId: ElementId("Event_ClaimReceived"),
          startedAt: STARTED_AT,
          endedAt: CLAIM_RECEIVED_AT,
          canceled: false,
        },
        { elementId: CHECK, startedAt: CLAIM_RECEIVED_AT, canceled: false },
      ],
    }
    return { instances: [run], incidents: [] }
  }
}
