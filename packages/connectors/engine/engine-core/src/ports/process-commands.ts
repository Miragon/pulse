import type { BulkOperationId, ElementId, IncidentId, InstanceId } from "../model/ids.js"
import type { MigrationPlan } from "../model/migrations.js"

export interface VariableChange {
  readonly name: string
  readonly valueJson: string
  readonly type?: string
}

export interface TokenMove {
  readonly fromElementId: ElementId
  readonly toElementId: ElementId
  readonly reason: string
}

export interface CancelOptions {
  readonly reason?: string
}

export interface IncidentRetries {
  retryIncident(incidentId: IncidentId): Promise<void>
}

export interface VariableChanges {
  setVariable(instanceId: InstanceId, change: VariableChange): Promise<void>
}

export interface TokenMoves {
  moveToken(instanceId: InstanceId, move: TokenMove): Promise<void>
}

export interface InstanceCancellations {
  cancelInstance(instanceId: InstanceId, reason: string): Promise<void>
}

export interface BulkCancellations {
  cancelInstances(
    instanceIds: readonly InstanceId[],
    options?: CancelOptions,
  ): Promise<BulkOperationId>
  stopBulkOperation(bulkOperationId: BulkOperationId): Promise<void>
}

export interface InstanceMigrations {
  migrateInstances(
    plan: MigrationPlan,
    instanceIds: readonly InstanceId[],
  ): Promise<BulkOperationId>
}

export interface ProcessCommands
  extends IncidentRetries, VariableChanges, TokenMoves, BulkCancellations, InstanceMigrations {}
