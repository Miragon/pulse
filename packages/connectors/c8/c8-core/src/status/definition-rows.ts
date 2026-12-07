import type { DefinitionSummary, JobCount } from "@miragon/pulse-engine-core"
import { TextOrder } from "./text-order.js"

export interface ClusterDefinitionStatus {
  readonly key: string
  readonly tenantId?: string
  readonly name?: string
  readonly latestVersion: number
  readonly versions: null
  readonly instances: number
  readonly failedJobs: number | null
  readonly failedJobsAtLeast?: true
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

export class DefinitionRows {
  static listed(
    inScope: readonly DefinitionSummary[],
    keys: readonly string[],
  ): DefinitionSummary[] {
    return inScope
      .filter(
        ({ latest, running, incidents }) =>
          keys.includes(latest.bpmnProcessId) || running + incidents > 0,
      )
      .sort((left, right) => DefinitionRows.compare(left, right))
  }

  static of(
    listed: readonly DefinitionSummary[],
    failedJobs: readonly JobCount[] | null,
  ): ClusterDefinitionStatus[] {
    return listed.map((process, index) =>
      DefinitionRows.rowOf(process, failedJobs === null ? null : (failedJobs[index] ?? null)),
    )
  }

  private static rowOf(
    { latest, running, incidents, incidentsAtLeast }: DefinitionSummary,
    failed: JobCount | null,
  ): ClusterDefinitionStatus {
    return {
      key: latest.bpmnProcessId,
      ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
      ...(latest.name === undefined ? {} : { name: latest.name }),
      latestVersion: latest.version,
      versions: null,
      instances: running,
      failedJobs: failed?.count ?? null,
      ...(failed?.atLeast === true ? { failedJobsAtLeast: true } : {}),
      incidents,
      ...(incidentsAtLeast === true ? { incidentsAtLeast } : {}),
    }
  }

  private static compare(left: DefinitionSummary, right: DefinitionSummary): number {
    return (
      right.incidents - left.incidents ||
      right.running - left.running ||
      TextOrder.compare(left.latest.bpmnProcessId, right.latest.bpmnProcessId) ||
      TextOrder.tenants(left.latest.tenantId ?? undefined, right.latest.tenantId ?? undefined)
    )
  }
}
