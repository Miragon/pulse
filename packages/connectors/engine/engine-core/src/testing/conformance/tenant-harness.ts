import type { DefinitionId, InstanceId } from "../../model/ids.js"
import type { ProcessRuntime } from "../../ports/process-runtime.js"
import type { SeededWorld } from "./harness.js"
import type { TenantDeploymentAlias, TenantInstanceAlias } from "./world/tenant-world.js"

export interface SeededTenantWorld {
  readonly definitionIds: Readonly<Record<TenantDeploymentAlias, DefinitionId>>
  readonly instanceIds: Readonly<Record<TenantInstanceAlias, InstanceId>>
}

export interface TenantHarness {
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
  readonly tenantWorld: SeededTenantWorld
}

export type PrepareTenantHarness = () => Promise<TenantHarness>

export interface TenantConformanceCase {
  readonly name: string
  run(harness: TenantHarness): Promise<void>
}

export const TENANT_CASE = {
  tenantsApart:
    "tenants: a key deployed in two tenants is a process in each with its own latest version, apart from the one without a tenant",
  tenantVersions:
    "tenants: a process's versions are its tenant's alone, newest first, and a version without a tenant names none",
  tenantCalls:
    "tenants: a call activity starts the called process of its caller's tenant, never another tenant's newer version",
  tenantInstances:
    "tenants: an instance filter with a tenant holds its processes' instances alone, a process's across its versions, no tenant those of none, counted alike",
  tenantIncidents:
    "tenants: an incident filter with a tenant holds its processes' open incidents alone, a process's across its versions, no tenant those of none",
  tenantJobs:
    "tenants: a job filter with a tenant holds its processes' jobs alone, a process's across its versions, no tenant those of none, counted alike",
  tenantTasks:
    "tenants: a task filter with a tenant holds its processes' open tasks alone, no tenant those of none, counted alike",
  tenantCauses:
    "tenants: incidents of one failure share one cause at their element, across versions and tenants, apart from a failure at another element, and group by process and tenant, one group in each tenant",
} as const

export type TenantCaseName = (typeof TENANT_CASE)[keyof typeof TENANT_CASE]
