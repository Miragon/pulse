import type { CommandWorld } from "../conformance/command-harness.js"
import type { SeededWorld } from "../conformance/harness.js"
import type { SeededJobWorld } from "../conformance/job-harness.js"
import type { SeededTenantWorld } from "../conformance/tenant-harness.js"
import {
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  type TenantDeploymentAlias,
  type TenantInstanceAlias,
} from "../conformance/world/tenant-world.js"
import {
  WORLD_BULK_INSTANCES,
  WORLD_COMMAND_INSTANCES,
  WORLD_DEPLOYMENTS,
  WORLD_INSTANCES,
  WORLD_MIGRATION_INSTANCES,
  type DeploymentAlias,
  type MigrationSet,
  type WorldInstance,
} from "../conformance/world/world.js"
import { BulkOperationId, DefinitionId, IncidentId, InstanceId } from "../../model/ids.js"
import type { FakeEngineState } from "./fake-engine-state.js"
import { FakeJobWorld } from "./fake-job-world.js"
import { FakeWorldSimulation, type AnyWorldInstance } from "./fake-world-simulation.js"

export interface FakeWorldSeed {
  readonly state: FakeEngineState
  readonly world: SeededWorld
}

export interface FakeTenantWorldSeed extends FakeWorldSeed {
  readonly tenantWorld: SeededTenantWorld
}

export interface FakeJobWorldSeed extends FakeWorldSeed {
  readonly jobWorld: SeededJobWorld
}

export interface FakeCommandWorldSeed {
  readonly state: FakeEngineState
  readonly world: CommandWorld
}

const UNKNOWN = {
  definitionId: DefinitionId("unknown:1"),
  instanceId: InstanceId("unknown-instance"),
  incidentId: IncidentId("unknown-incident"),
  bulkOperationId: BulkOperationId("unknown-bulk"),
}

export class FakeWorld {
  static seed(): FakeWorldSeed {
    return {
      state: FakeWorld.stateOf(WORLD_INSTANCES),
      world: {
        definitionIds: FakeWorld.definitionIds(),
        instanceIds: FakeWorld.idsOf(WORLD_INSTANCES),
        unknown: UNKNOWN,
      },
    }
  }

  static seedWithTenants(): FakeTenantWorldSeed {
    const { state, world } = FakeWorld.seed()
    const deployed = WORLD_TENANT_DEPLOYMENTS.map((deployment) => ({
      alias: deployment.alias,
      definition: FakeWorldSimulation.tenantDefinitionOf(deployment),
    }))
    const refs = new Map(deployed.map(({ alias, definition }) => [alias, definition.ref]))
    const simulation = new FakeWorldSimulation()
    const runs = WORLD_TENANT_INSTANCES.flatMap((instance) => {
      const ref = refs.get(instance.deployment)
      return ref === undefined ? [] : [simulation.simulateTenantLabel(instance, ref)]
    })
    const definitionIds = Object.fromEntries(
      deployed.map(({ alias, definition }) => [alias, definition.ref.id]),
    ) as Record<TenantDeploymentAlias, DefinitionId>
    const instanceIds = Object.fromEntries(
      WORLD_TENANT_INSTANCES.map(({ businessKey }) => [
        businessKey,
        InstanceId(`fake-${businessKey}`),
      ]),
    ) as Record<TenantInstanceAlias, InstanceId>
    return {
      state: {
        ...state,
        definitions: [...state.definitions, ...deployed.map(({ definition }) => definition)],
        instances: [...state.instances, ...runs.flatMap((run) => run.instances)],
        incidents: [...state.incidents, ...runs.flatMap((run) => run.incidents)],
      },
      world,
      tenantWorld: { definitionIds, instanceIds },
    }
  }

  static seedWithJobs(): FakeJobWorldSeed {
    const { state, world } = FakeWorld.seed()
    const { definition, instances, jobWorld } = FakeJobWorld.simulated()
    return {
      state: {
        ...state,
        definitions: [...state.definitions, definition],
        instances: [...state.instances, ...instances],
      },
      world,
      jobWorld,
    }
  }

  static seedForCommands(): FakeCommandWorldSeed {
    const { cancel, stop } = WORLD_BULK_INSTANCES
    const migration = Object.values(WORLD_MIGRATION_INSTANCES).flat()
    return {
      state: FakeWorld.stateOf([
        ...WORLD_INSTANCES,
        ...WORLD_COMMAND_INSTANCES,
        ...cancel,
        ...stop,
        ...migration,
      ]),
      world: {
        instanceIds: FakeWorld.idsOf(WORLD_COMMAND_INSTANCES),
        bulkInstanceIds: {
          cancel: Object.values(FakeWorld.idsOf(cancel)),
          stop: Object.values(FakeWorld.idsOf(stop)),
        },
        migrationInstanceIds: FakeWorld.migrationIds(),
        definitionIds: FakeWorld.definitionIds(),
        unknown: UNKNOWN,
      },
    }
  }

  private static definitionIds(): Record<DeploymentAlias, DefinitionId> {
    return Object.fromEntries(
      WORLD_DEPLOYMENTS.map(({ alias }) => [alias, FakeWorldSimulation.definitionOf(alias).ref.id]),
    ) as Record<DeploymentAlias, DefinitionId>
  }

  private static migrationIds(): Record<MigrationSet, readonly InstanceId[]> {
    const idsOf = (set: MigrationSet) =>
      Object.values(FakeWorld.idsOf(WORLD_MIGRATION_INSTANCES[set]))
    return {
      whole: idsOf("whole"),
      partial: idsOf("partial"),
      skip: idsOf("skip"),
      stay: idsOf("stay"),
    }
  }

  private static stateOf(instances: readonly AnyWorldInstance[]): FakeEngineState {
    const simulation = new FakeWorldSimulation()
    const simulated = instances.map((instance) => simulation.simulate(instance))
    return {
      engine: { product: "Fake engine", version: "1.0.0" },
      definitions: WORLD_DEPLOYMENTS.map(({ alias }) => FakeWorldSimulation.definitionOf(alias)),
      instances: simulated.flatMap((outcome) => outcome.instances),
      incidents: simulated.flatMap((outcome) => outcome.incidents),
    }
  }

  private static idsOf<Alias extends string>(
    instances: readonly WorldInstance<Alias>[],
  ): Record<Alias, InstanceId> {
    return Object.fromEntries(
      instances.map(({ businessKey }) => [businessKey, InstanceId(`fake-${businessKey}`)]),
    ) as Record<Alias, InstanceId>
  }
}
