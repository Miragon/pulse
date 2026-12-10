import type {
  BulkCancellations,
  IncidentRetries,
  InstanceCancellations,
  InstanceMigrations,
  TokenMoves,
  VariableChanges,
} from "@miragon/pulse-engine-core"

type Unanswered<Port> = { readonly [Method in keyof Port]?: never }

export type Answered<Port> = Port | Unanswered<Port>

export interface IncidentRetryRule {
  readonly retriesIncidentType?: (incidentType: string) => boolean
}

export type EngineCommands = Answered<IncidentRetries> &
  IncidentRetryRule &
  Answered<VariableChanges> &
  Answered<TokenMoves> &
  Answered<BulkCancellations> &
  Answered<InstanceMigrations> &
  Answered<InstanceCancellations>
