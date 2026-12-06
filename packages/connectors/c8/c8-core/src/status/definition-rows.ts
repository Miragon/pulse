import type { DefinitionSummary } from "@miragon/pulse-engine-core"
import { TextOrder } from "./text-order.js"

export interface ClusterDefinitionStatus {
  readonly key: string
  readonly tenantId?: string
  readonly name?: string
  readonly latestVersion: number
  readonly versions: null
  readonly instances: number
  readonly failedJobs: null
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

export class DefinitionRows {
  static of(
    inScope: readonly DefinitionSummary[],
    keys: readonly string[],
  ): ClusterDefinitionStatus[] {
    return inScope
      .map((process) => DefinitionRows.rowOf(process))
      .filter((row) => keys.includes(row.key) || row.instances + row.incidents > 0)
      .sort((left, right) => DefinitionRows.compare(left, right))
  }

  private static rowOf({
    latest,
    running,
    incidents,
    incidentsAtLeast,
  }: DefinitionSummary): ClusterDefinitionStatus {
    return {
      key: latest.bpmnProcessId,
      ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
      ...(latest.name === undefined ? {} : { name: latest.name }),
      latestVersion: latest.version,
      versions: null,
      instances: running,
      failedJobs: null,
      incidents,
      ...(incidentsAtLeast === true ? { incidentsAtLeast } : {}),
    }
  }

  private static compare(left: ClusterDefinitionStatus, right: ClusterDefinitionStatus): number {
    return (
      right.incidents - left.incidents ||
      right.instances - left.instances ||
      TextOrder.compare(left.key, right.key) ||
      TextOrder.tenants(left.tenantId, right.tenantId)
    )
  }
}
