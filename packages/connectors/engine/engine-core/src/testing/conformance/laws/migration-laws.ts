import type { BulkOperation } from "../../../model/bulk-operations.js"
import type { BulkOperationId, DefinitionId, InstanceId } from "../../../model/ids.js"
import type { MigrationPlan } from "../../../model/migrations.js"
import type { BulkCancellations, InstanceMigrations } from "../../../ports/process-commands.js"
import {
  INSTANCE_MIGRATION_CASE,
  MIGRATION_STOP_CASE,
  type CommandConformanceCase,
  type CommandHarness,
} from "../command-harness.js"
import { Ensure } from "../ensure.js"
import { WORLD_ELEMENT, WORLD_MIGRATION } from "../world/world.js"

interface Footprint {
  readonly waitingAt: readonly string[]
  readonly hasIncident: boolean
}

class MigrationSteps {
  static source(harness: CommandHarness<unknown>): DefinitionId {
    return harness.world.definitionIds[WORLD_MIGRATION.source]
  }

  static target(harness: CommandHarness<unknown>): DefinitionId {
    return harness.world.definitionIds[WORLD_MIGRATION.target]
  }

  static proposal(harness: CommandHarness<unknown>, law: string): Promise<MigrationPlan> {
    return Ensure.defined(
      harness.runtime.proposeMigration?.(
        MigrationSteps.source(harness),
        MigrationSteps.target(harness),
      ),
      law,
      "an engine that migrates also proposes migration plans",
    )
  }

  static async withoutReview(
    harness: CommandHarness<unknown>,
    law: string,
  ): Promise<MigrationPlan> {
    const proposal = await MigrationSteps.proposal(harness, law)
    return {
      ...proposal,
      mappings: proposal.mappings.filter(
        (mapping) => mapping.sourceElementId !== WORLD_ELEMENT.reviewOrder,
      ),
    }
  }

  static async workedOff(
    harness: CommandHarness<unknown>,
    id: BulkOperationId,
    law: string,
  ): Promise<BulkOperation> {
    let workedOff: BulkOperation | undefined
    await Ensure.eventually(async () => {
      const operation = Ensure.defined(
        await harness.runtime.getBulkOperation(id),
        law,
        `the operation ${id} is unknown`,
      )
      const worked = (operation.completed ?? 0) + (operation.failed ?? 0)
      const done = operation.total !== undefined && operation.total > 0 && worked >= operation.total
      Ensure.that(
        operation.state === "ended" || done,
        law,
        `the operation is still ${operation.state} with ${worked} of ${operation.total} worked off`,
      )
      workedOff = operation
    }, harness.asyncWork)
    const operation = Ensure.defined(workedOff, law, "the operation was never worked off")
    Ensure.that(
      operation.kind === "migrateInstances",
      law,
      `the operation is of kind ${operation.kind}`,
    )
    return operation
  }

  static async count(
    harness: CommandHarness<unknown>,
    definitionId: DefinitionId,
    instanceIds: readonly InstanceId[],
  ): Promise<number> {
    const { count } = await harness.runtime.countInstances({
      definitionId,
      instanceIds,
      lifecycle: "running",
    })
    return count
  }

  static async footprints(
    harness: CommandHarness<unknown>,
    ids: readonly InstanceId[],
  ): Promise<ReadonlyMap<InstanceId, Footprint>> {
    const details = await Promise.all(ids.map((id) => harness.runtime.getInstanceDetail(id)))
    return new Map(
      details.flatMap((detail) =>
        detail === undefined
          ? []
          : [
              [
                detail.instance.id,
                {
                  waitingAt: detail.waitStates.map((wait) => wait.elementId).sort(),
                  hasIncident: detail.instance.hasIncident,
                },
              ],
            ],
      ),
    )
  }
}

const migrationMovesExactly: CommandConformanceCase<InstanceMigrations> = {
  name: INSTANCE_MIGRATION_CASE.migrationMovesExactly,
  async run(harness) {
    const ids = harness.world.migrationInstanceIds.whole
    const before = await MigrationSteps.footprints(harness, ids)
    const plan = await MigrationSteps.proposal(harness, this.name)
    const id = await harness.commands.migrateInstances(plan, ids)
    const operation = await MigrationSteps.workedOff(harness, id, this.name)
    Ensure.that((operation.failed ?? 0) === 0, this.name, `${operation.failed} items failed`)
    await Ensure.eventually(async () => {
      const moved = await MigrationSteps.count(harness, MigrationSteps.target(harness), ids)
      Ensure.that(moved === ids.length, this.name, `${moved} of ${ids.length} are on the target`)
    }, harness.writeVisibility)
    const after = await MigrationSteps.footprints(harness, ids)
    Ensure.that(
      Ensure.describe([...after]) === Ensure.describe([...before]),
      this.name,
      `before ${Ensure.describe([...before])}, after ${Ensure.describe([...after])}`,
    )
    const stay = harness.world.migrationInstanceIds.stay
    const stayed = await MigrationSteps.count(harness, MigrationSteps.source(harness), stay)
    Ensure.that(stayed === stay.length, this.name, "an instance that was not given moved too")
  },
}

const migrationReportsFailures: CommandConformanceCase<InstanceMigrations> = {
  name: INSTANCE_MIGRATION_CASE.migrationReportsFailures,
  async run(harness) {
    const plan = await MigrationSteps.withoutReview(harness, this.name)
    const ids = harness.world.migrationInstanceIds.partial
    const id = await harness.commands.migrateInstances(plan, ids)
    await MigrationSteps.workedOff(harness, id, this.name)
    await Ensure.eventually(async () => {
      const stayed = await MigrationSteps.count(harness, MigrationSteps.source(harness), ids)
      const moved = await MigrationSteps.count(harness, MigrationSteps.target(harness), ids)
      Ensure.that(
        stayed === 2 && moved === 1,
        this.name,
        `${stayed} stayed on the source and ${moved} moved; expected 2 and 1`,
      )
    }, harness.writeVisibility)
    const failures = await harness.runtime.getBulkFailures(id)
    Ensure.that(
      failures.length > 0 &&
        failures.every(
          (failure) =>
            failure.reason.trim() !== "" &&
            (failure.instanceId === undefined || ids.includes(failure.instanceId)),
        ),
      this.name,
      `expected reasons naming only submitted instances, got ${Ensure.describe(failures)}`,
    )
  },
}

const migrationSkipsEnded: CommandConformanceCase<InstanceMigrations> = {
  name: INSTANCE_MIGRATION_CASE.migrationSkipsEnded,
  async run(harness) {
    const plan = await MigrationSteps.proposal(harness, this.name)
    const ended = harness.world.instanceIds["CMD-ENDED"]
    const gone = [ended, harness.world.unknown.instanceId]
    const running = harness.world.migrationInstanceIds.skip
    const id = await harness.commands.migrateInstances(plan, [...gone, ...running])
    const operation = await MigrationSteps.workedOff(harness, id, this.name)
    Ensure.that((operation.failed ?? 0) === 0, this.name, `${operation.failed} items failed`)
    await Ensure.eventually(async () => {
      const moved = await MigrationSteps.count(harness, MigrationSteps.target(harness), running)
      Ensure.that(moved === running.length, this.name, `${moved} of ${running.length} moved`)
    }, harness.writeVisibility)
    const state = (await harness.runtime.getInstanceDetail(ended))?.instance.state
    Ensure.that(state === "completed", this.name, `CMD-ENDED is ${state}`)
    await Ensure.rejected(
      harness.commands.migrateInstances(plan, gone).then(() => undefined),
      this.name,
      "migrating only ended and unknown instances",
    )
  },
}

const migrationStopHalts: CommandConformanceCase<InstanceMigrations & BulkCancellations> = {
  name: MIGRATION_STOP_CASE.migrationStopHalts,
  async run(harness) {
    const keepingTheReviewOnTheSource = await MigrationSteps.withoutReview(harness, this.name)
    const id = await harness.commands.migrateInstances(
      keepingTheReviewOnTheSource,
      harness.world.migrationInstanceIds.stay,
    )
    await MigrationSteps.workedOff(harness, id, this.name)
    await harness.commands.stopBulkOperation(id)
    await Ensure.eventually(async () => {
      const operation = Ensure.defined(
        await harness.runtime.getBulkOperation(id),
        this.name,
        `the operation ${id} is unknown after Stop`,
      )
      Ensure.that(operation.state !== "running", this.name, "the operation runs on after Stop")
    }, harness.writeVisibility)
  },
}

export const INSTANCE_MIGRATION_LAWS: readonly CommandConformanceCase<InstanceMigrations>[] = [
  migrationMovesExactly,
  migrationReportsFailures,
  migrationSkipsEnded,
]

export const MIGRATION_STOP_LAWS: readonly CommandConformanceCase<
  InstanceMigrations & BulkCancellations
>[] = [migrationStopHalts]
