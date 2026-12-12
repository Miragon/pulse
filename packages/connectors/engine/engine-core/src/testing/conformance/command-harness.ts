import type { DefinitionId, InstanceId } from "../../model/ids.js"
import type { ProcessCommands } from "../../ports/process-commands.js"
import type { ProcessRuntime } from "../../ports/process-runtime.js"
import type { UnknownIds } from "./harness.js"
import type {
  BulkSet,
  CommandInstanceAlias,
  DeploymentAlias,
  IncidentRetryAlias,
  InstanceCancelAlias,
  MigrationSet,
  VariableChangeAlias,
} from "./world/world.js"

export interface CommandWorld {
  readonly instanceIds: Readonly<Record<CommandInstanceAlias, InstanceId>>
  readonly bulkInstanceIds: Readonly<Record<BulkSet, readonly InstanceId[]>>
  readonly migrationInstanceIds: Readonly<Record<MigrationSet, readonly InstanceId[]>>
  readonly definitionIds: Readonly<Record<DeploymentAlias, DefinitionId>>
  readonly unknown: UnknownIds
}

export interface IncidentRetryWorld {
  readonly instanceIds: Readonly<Record<IncidentRetryAlias, InstanceId>>
  readonly unknown: Pick<UnknownIds, "incidentId">
}

export interface VariableChangeWorld {
  readonly instanceIds: Readonly<Record<VariableChangeAlias, InstanceId>>
  readonly unknown: Pick<UnknownIds, "instanceId">
}

export interface InstanceCancelWorld {
  readonly instanceIds: Readonly<Record<InstanceCancelAlias, InstanceId>>
  readonly unknown: Pick<UnknownIds, "instanceId">
}

export interface WriteVisibility {
  readonly withinMs: number
  wait(ms: number): Promise<void>
}

export interface CommandHarness<Commands = ProcessCommands, World = CommandWorld> {
  readonly runtime: ProcessRuntime
  readonly commands: Commands
  readonly world: World
  readonly writeVisibility?: WriteVisibility
  readonly asyncWork?: WriteVisibility
}

export type PrepareCommandHarness<Commands = ProcessCommands, World = CommandWorld> = () => Promise<
  CommandHarness<Commands, World>
>

export interface CommandConformanceCase<Commands = ProcessCommands, World = CommandWorld> {
  readonly name: string
  run(harness: CommandHarness<Commands, World>): Promise<void>
}

export const INCIDENT_RETRY_CASE = {
  retryClosesIncident: "incident retries: retrying an incident closes exactly that incident",
  retryRejected: "incident retries: retrying an unknown or already closed incident is rejected",
} as const

export const VARIABLE_CHANGE_CASE = {
  variableReadsBack: "variable changes: a changed variable reads back with its new value and kind",
  variableLossless: "variable changes: large integers and JSON structures survive a change",
  variableEndedLossless:
    "variable changes: an ended instance's large integer is refused a change and reads with every digit, as an integer",
  variableRejected:
    "variable changes: changing a variable of an unknown or ended instance is rejected",
} as const

export const INSTANCE_CANCELLATION_CASE = {
  cancelEnds:
    "instance cancellations: a cancelled instance ends as terminated, its open incidents close and another instance runs on",
  cancelEndsCalled:
    "instance cancellations: a cancelled root ends with the instances it called, which read terminated too",
  cancelRefusesCalled:
    "instance cancellations: cancelling a called instance is rejected, names its root instance and changes nothing",
  cancelRejected:
    "instance cancellations: cancelling an unknown or ended instance, or without a reason, is rejected and changes nothing",
} as const

export const TOKEN_MOVE_CASE = {
  moveSkips:
    "token moves: a moved token waits at its target, its source and its incident are gone and the instance runs on",
  moveReruns:
    "token moves: a token moved onto its own element runs that element again instead of the old run",
  moveRejected:
    "token moves: a move in an unknown or ended instance, without a reason, from an element without a token or with several tokens is rejected and changes nothing",
} as const

export const BULK_CANCELLATION_CASE = {
  bulkCancelEndsExactly:
    "bulk cancellations: cancelling instances ends exactly those instances and the operation reports its progress",
  bulkSkipsEnded:
    "bulk cancellations: instances that already ended are left alone and not counted as failed",
  bulkStopHalts:
    "bulk cancellations: a stopped operation stops running and soon cancels nothing more",
  bulkUnknown: "bulk cancellations: an unknown operation is undefined and stopping it is rejected",
} as const

export const INSTANCE_MIGRATION_CASE = {
  migrationMovesExactly:
    "instance migrations: migrating instances with the proposal moves exactly those to the target, at the same elements, incidents included",
  migrationReportsFailures:
    "instance migrations: instances at an element without a mapping stay on the source and the operation names why",
  migrationSkipsEnded:
    "instance migrations: instances that already ended are left alone and not counted as failed, and nothing left is rejected",
} as const

export const MIGRATION_STOP_CASE = {
  migrationStopHalts:
    "migration stops: the bulk Stop halts a migration operation, which stays known and runs no more",
} as const

export const COMMAND_CASE = {
  ...INCIDENT_RETRY_CASE,
  ...VARIABLE_CHANGE_CASE,
  ...TOKEN_MOVE_CASE,
  ...BULK_CANCELLATION_CASE,
  ...INSTANCE_MIGRATION_CASE,
  ...MIGRATION_STOP_CASE,
} as const

export type CommandCaseName = (typeof COMMAND_CASE)[keyof typeof COMMAND_CASE]
