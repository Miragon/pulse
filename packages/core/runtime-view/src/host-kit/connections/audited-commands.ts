import type {
  BulkOperationId,
  CancelOptions,
  IncidentId,
  InstanceId,
  MigrationPlan,
  ProcessCommands,
  TokenMove,
  VariableChange,
} from "@miragon/pulse-engine-core"
import type { AuditedEngine, AuditedWrite, WriteAudit } from "./write-audit.js"

export interface ReferencingCommands extends ProcessCommands {
  readonly withOperationReference?: ((operationReference: number) => ProcessCommands) | undefined
}

type CommandWrite<Result> = Omit<AuditedWrite<Result>, "run" | "sendsReference"> & {
  run(commands: ProcessCommands): Promise<Result>
}

export class AuditedCommands implements ProcessCommands {
  constructor(
    private readonly commands: ReferencingCommands,
    private readonly engine: AuditedEngine,
    private readonly audit: WriteAudit,
    private readonly signedIn: boolean,
  ) {}

  retryIncident(incidentId: IncidentId): Promise<void> {
    return this.recordWrite({
      operation: "retryIncident",
      fields: `incident=${incidentId}`,
      run: (commands) => commands.retryIncident(incidentId),
    })
  }

  setVariable(instanceId: InstanceId, change: VariableChange): Promise<void> {
    return this.recordWrite({
      operation: "setVariable",
      fields: `instance=${instanceId} ${this.changeFields(change)}`,
      run: (commands) => commands.setVariable(instanceId, change),
    })
  }

  moveToken(instanceId: InstanceId, move: TokenMove): Promise<void> {
    const ends = `from=${JSON.stringify(move.fromElementId)} to=${JSON.stringify(move.toElementId)}`
    const reason = `reasonChars=${move.reason.trim().length}${this.signedIn ? "" : " oplog=none"}`
    return this.recordWrite({
      operation: "moveToken",
      fields: `instance=${instanceId} ${ends} ${reason}`,
      run: (commands) => commands.moveToken(instanceId, move),
    })
  }

  cancelInstances(
    instanceIds: readonly InstanceId[],
    options?: CancelOptions,
  ): Promise<BulkOperationId> {
    this.audit.recordIds(this.engine, "cancelInstances", instanceIds)
    return this.recordWrite({
      operation: "cancelInstances",
      fields: `count=${instanceIds.length} reason=${options?.reason === undefined ? "none" : "given"}`,
      run: (commands) => commands.cancelInstances(instanceIds, options),
      resultFields: (bulkOperationId) => `bulk=${bulkOperationId}`,
    })
  }

  migrateInstances(
    plan: MigrationPlan,
    instanceIds: readonly InstanceId[],
  ): Promise<BulkOperationId> {
    const pairs = plan.mappings.map(
      (mapping) => `${mapping.sourceElementId}>${mapping.targetElementId}`,
    )
    this.audit.recordParts(this.engine, "migrateInstancesPlan", "map", pairs)
    this.audit.recordIds(this.engine, "migrateInstances", instanceIds)
    return this.recordWrite({
      operation: "migrateInstances",
      fields: `source=${plan.sourceDefinitionId} target=${plan.targetDefinitionId} mappings=${pairs.length} count=${instanceIds.length}${this.signedIn ? "" : " oplog=none"}`,
      run: (commands) => commands.migrateInstances(plan, instanceIds),
      resultFields: (bulkOperationId) => `bulk=${bulkOperationId}`,
    })
  }

  stopBulkOperation(bulkOperationId: BulkOperationId): Promise<void> {
    return this.recordWrite({
      operation: "stopBulkOperation",
      fields: `bulk=${bulkOperationId}`,
      run: (commands) => commands.stopBulkOperation(bulkOperationId),
    })
  }

  private recordWrite<Result>(write: CommandWrite<Result>): Promise<Result> {
    const referenced = this.commands.withOperationReference
    return this.audit.recordWrite(this.engine, {
      ...write,
      sendsReference: referenced !== undefined,
      run: (reference) =>
        write.run(
          reference === undefined || referenced === undefined
            ? this.commands
            : referenced(reference),
        ),
    })
  }

  private changeFields(change: VariableChange): string {
    const bytes = new TextEncoder().encode(change.valueJson).length
    return `variable=${JSON.stringify(change.name)} type=${change.type ?? "inferred"} bytes=${bytes}`
  }
}
