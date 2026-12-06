import type {
  BpmnProcessId,
  DefinitionId,
  DefinitionRef,
  ElementId,
  InstanceCount,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"

declare const job: unique symbol

export type JobId = string & { readonly [job]: "JobId" }

export interface JobFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly tenantId?: TenantId | null
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId | null
  readonly withoutRetries?: true
}

export interface JobSummary {
  readonly id: JobId
  readonly instanceId?: InstanceId
  readonly definition?: DefinitionRef
  readonly elementId?: ElementId
  readonly retriesLeft: number
  readonly message?: string
  readonly createdAt?: IsoTimestamp
}

export type JobCount = InstanceCount
