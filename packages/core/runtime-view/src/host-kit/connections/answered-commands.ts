import {
  RuntimeError,
  type BulkCancellations,
  type BulkOperationId,
  type CancelOptions,
  type IncidentId,
  type IncidentRetries,
  type InstanceId,
  type InstanceMigrations,
  type MigrationPlan,
  type ProcessCommands,
  type TokenMove,
  type TokenMoves,
  type VariableChange,
  type VariableChanges,
} from "@miragon/pulse-engine-core"
import type { Answered, EngineCommands, IncidentRetryRule } from "../../ports/index.js"
import type { ReferencingCommands } from "./audited-commands.js"

export class AnsweredCommands implements ReferencingCommands {
  readonly withOperationReference: ((operationReference: number) => ProcessCommands) | undefined

  constructor(private readonly answered: EngineCommands) {
    const referenced = answered.withOperationReference
    this.withOperationReference =
      referenced === undefined
        ? undefined
        : (operationReference) => new AnsweredCommands(referenced(operationReference))
  }

  static alike(answered: EngineCommands, commands: ProcessCommands): EngineCommands {
    return {
      ...AnsweredCommands.retries(answered, commands),
      ...AnsweredCommands.changes(answered, commands),
      ...AnsweredCommands.moves(answered, commands),
      ...AnsweredCommands.cancellations(answered, commands),
      ...AnsweredCommands.migrations(answered, commands),
    }
  }

  retryIncident(incidentId: IncidentId): Promise<void> {
    return this.answered.retryIncident?.(incidentId) ?? AnsweredCommands.unanswered()
  }

  setVariable(instanceId: InstanceId, change: VariableChange): Promise<void> {
    return this.answered.setVariable?.(instanceId, change) ?? AnsweredCommands.unanswered()
  }

  moveToken(instanceId: InstanceId, move: TokenMove): Promise<void> {
    return this.answered.moveToken?.(instanceId, move) ?? AnsweredCommands.unanswered()
  }

  cancelInstances(
    instanceIds: readonly InstanceId[],
    options?: CancelOptions,
  ): Promise<BulkOperationId> {
    return this.answered.cancelInstances?.(instanceIds, options) ?? AnsweredCommands.unanswered()
  }

  migrateInstances(
    plan: MigrationPlan,
    instanceIds: readonly InstanceId[],
  ): Promise<BulkOperationId> {
    return this.answered.migrateInstances?.(plan, instanceIds) ?? AnsweredCommands.unanswered()
  }

  stopBulkOperation(bulkOperationId: BulkOperationId): Promise<void> {
    return this.answered.stopBulkOperation?.(bulkOperationId) ?? AnsweredCommands.unanswered()
  }

  private static retries(
    answered: EngineCommands,
    commands: IncidentRetries,
  ): Answered<IncidentRetries> & IncidentRetryRule {
    const rule = answered.retriesIncidentType
    return answered.retryIncident === undefined
      ? {}
      : {
          retryIncident: (incidentId) => commands.retryIncident(incidentId),
          ...(rule === undefined ? {} : { retriesIncidentType: rule }),
        }
  }

  private static changes(
    answered: EngineCommands,
    commands: VariableChanges,
  ): Answered<VariableChanges> {
    return answered.setVariable === undefined
      ? {}
      : { setVariable: (instanceId, change) => commands.setVariable(instanceId, change) }
  }

  private static moves(answered: EngineCommands, commands: TokenMoves): Answered<TokenMoves> {
    return answered.moveToken === undefined
      ? {}
      : { moveToken: (instanceId, move) => commands.moveToken(instanceId, move) }
  }

  private static cancellations(
    answered: EngineCommands,
    commands: BulkCancellations,
  ): Answered<BulkCancellations> {
    return answered.cancelInstances === undefined
      ? {}
      : {
          cancelInstances: (instanceIds, options) => commands.cancelInstances(instanceIds, options),
          stopBulkOperation: (bulkOperationId) => commands.stopBulkOperation(bulkOperationId),
        }
  }

  private static migrations(
    answered: EngineCommands,
    commands: InstanceMigrations,
  ): Answered<InstanceMigrations> {
    return answered.migrateInstances === undefined
      ? {}
      : { migrateInstances: (plan, instanceIds) => commands.migrateInstances(plan, instanceIds) }
  }

  private static unanswered(): Promise<never> {
    return Promise.reject(
      new RuntimeError("unsupported", "This engine does not take this write from Pulse."),
    )
  }
}
