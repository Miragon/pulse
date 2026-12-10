import type { DefinitionSummary, IncidentCount } from "@miragon/pulse-engine-core"

export interface ClusterProcesses {
  readonly definitions: readonly DefinitionSummary[]
  readonly cut: boolean
  readonly listed: boolean
  readonly openIncidents?: IncidentCount
}
