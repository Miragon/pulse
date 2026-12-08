import type {
  BulkCancellations,
  IncidentRetries,
  InstanceMigrations,
  TokenMoves,
  VariableChanges,
} from "@miragon/pulse-engine-core"

type Unanswered<Port> = { readonly [Method in keyof Port]?: never }

export type Answered<Port> = Port | Unanswered<Port>

export type EngineCommands = Answered<IncidentRetries> &
  Answered<VariableChanges> &
  Answered<TokenMoves> &
  Answered<BulkCancellations> &
  Answered<InstanceMigrations>
