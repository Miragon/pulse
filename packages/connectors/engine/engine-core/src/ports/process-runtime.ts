import type { BulkFailure, BulkOperation } from "../model/bulk-operations.js"
import type {
  BpmnProcessId,
  BulkOperationId,
  DefinitionId,
  IncidentId,
  InstanceId,
  TenantId,
} from "../model/ids.js"
import type { MigrationCheck, MigrationPlan } from "../model/migrations.js"
import type {
  IncidentCount,
  IncidentFilter,
  InstanceCount,
  InstanceFilter,
  JobCount,
  JobFilter,
  Page,
  PageRequest,
  TaskCount,
  TaskFilter,
  VariableConditionKind,
} from "../model/queries.js"
import type {
  CalledProcess,
  DefinitionRef,
  DefinitionSummary,
  ElementStatistics,
  EngineInfo,
  Incident,
  IncidentDetails,
  InstanceDetail,
  InstanceSummary,
  JobSummary,
  OpenTask,
  Variable,
  VersionSummary,
} from "../model/read-models.js"

export type CallingVersion = Pick<DefinitionRef, "id" | "tenantId">

export interface ProcessRuntime {
  describeEngine(): Promise<EngineInfo>
  listDefinitions(): Promise<readonly DefinitionSummary[]>
  listVersions(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<readonly VersionSummary[]>
  getDiagramXml(definitionId: DefinitionId): Promise<string | undefined>
  getElementStatistics(definitionId: DefinitionId): Promise<readonly ElementStatistics[]>
  getCalledProcesses(definition: CallingVersion): Promise<readonly CalledProcess[]>
  searchInstances(filter: InstanceFilter, page: PageRequest): Promise<Page<InstanceSummary>>
  countInstances(filter: InstanceFilter): Promise<InstanceCount>
  refusedVariableConditions?(): readonly VariableConditionKind[]
  listVariableNames(definitionId: DefinitionId): Promise<readonly string[]>
  getInstanceDetail(instanceId: InstanceId): Promise<InstanceDetail | undefined>
  getInstanceVariables(
    instanceId: InstanceId,
    name?: string,
  ): Promise<readonly Variable[] | undefined>
  searchIncidents(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>>
  countIncidents(filter: IncidentFilter): Promise<IncidentCount>
  getIncident(incidentId: IncidentId): Promise<Incident | undefined>
  getIncidentDetails(incidentId: IncidentId): Promise<IncidentDetails | undefined>
  searchJobs(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>>
  countJobs(filter: JobFilter): Promise<JobCount>
  searchOpenTasks(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>>
  countOpenTasks(filter: TaskFilter): Promise<TaskCount>
  getBulkOperation(bulkOperationId: BulkOperationId): Promise<BulkOperation | undefined>
  getBulkFailures(bulkOperationId: BulkOperationId): Promise<readonly BulkFailure[]>
  proposeMigration?(source: DefinitionId, target: DefinitionId): Promise<MigrationPlan>
  checkMigration?(plan: MigrationPlan): Promise<MigrationCheck>
}
