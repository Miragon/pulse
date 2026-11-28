import type {
  BulkOperationId,
  InstanceCount,
  InstanceFilter,
  InstanceId,
  InstanceSummary,
  MigrationPlan,
  ProcessCommands,
} from "@miragon/pulse-engine-core"
import type { BulkKind, ScopeCounts } from "../protocol/index.js"
import { MigrationFacts } from "../views/migration-facts.js"
import type { BulkAction, BulkWording } from "./bulk-action.js"
import { ScopeCount } from "./scope-count.js"

export interface MigrationVersions {
  readonly source: number
  readonly target: number
}

export class MigrateInstancesAction implements BulkAction {
  readonly kind: BulkKind = "migrateInstances"
  readonly sendsReason = false
  readonly wording: BulkWording

  constructor(
    readonly plan: MigrationPlan,
    versions: MigrationVersions,
  ) {
    this.wording = {
      offer: "Migrate to version…",
      verb: "migrate",
      doing: "Migrating",
      done: "migrated",
      eligible: `on v${versions.source}`,
      skipped: `ended or left v${versions.source}`,
      arrival: ` to v${versions.target}`,
      lasting: [],
      warning: MigrationFacts.UNDONE,
      notDone: "The engine could not migrate them.",
      stalled:
        "The engine has not migrated any more instances. Check that it runs its background jobs, then wait or stop.",
      reasonPrompt: "",
    }
  }

  eligible(instance: InstanceSummary): boolean {
    const running = instance.state === "running" || instance.state === "suspended"
    return running && instance.definition.id === this.plan.sourceDefinitionId
  }

  eligibleFilter(filter: InstanceFilter): InstanceFilter {
    return { ...filter, definitionId: this.plan.sourceDefinitionId, lifecycle: "running" }
  }

  arrivedFilter(filter: InstanceFilter): InstanceFilter {
    return { ...filter, definitionId: this.plan.targetDefinitionId }
  }

  matching(_filter: unknown, counts: ScopeCounts): InstanceCount {
    return ScopeCount.of(counts, "running")
  }

  submit(commands: ProcessCommands, instanceIds: readonly InstanceId[]): Promise<BulkOperationId> {
    return commands.migrateInstances(this.plan, instanceIds)
  }
}
