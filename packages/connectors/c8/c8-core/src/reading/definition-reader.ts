import type {
  BpmnProcessId,
  DefinitionSummary,
  IncidentCount,
  TenantId,
  VersionSummary,
} from "@miragon/pulse-engine-core"
import { DefinitionRefs } from "../mapping/definition-refs.js"
import { Tenants } from "../mapping/tenants.js"
import type { ClusterProcesses } from "../model/cluster-processes.js"
import type { VersionRuns } from "../model/version-runs.js"
import type { CamundaClient, DefinitionView, SearchFilter } from "../rest/index.js"
import { FewAtOnce } from "./few-at-once.js"
import { KeptVersions } from "./kept-versions.js"

interface Counts {
  readonly running: number
  readonly withIncident: number
}

interface IncidentCounts {
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

interface CountedRow {
  readonly bpmnProcessId: string
  readonly tenantId?: string | undefined
  readonly withoutIncident: number
  readonly withIncident: number
}

type CountsOfProcesses = ReadonlyMap<string, Counts>

const NO_INSTANCES: Counts = { running: 0, withIncident: 0 }
const NO_INCIDENTS: IncidentCounts = { incidents: 0 }

export class DefinitionReader {
  private readonly kept: KeptVersions

  constructor(private readonly client: CamundaClient) {
    this.kept = new KeptVersions(client)
  }

  async list(): Promise<DefinitionSummary[]> {
    const [latest, statistics] = await Promise.all([
      this.client.latestDefinitions(),
      this.client.processStatistics(),
    ])
    return this.summaries(latest, DefinitionReader.countsOf(statistics))
  }

  async read(): Promise<ClusterProcesses> {
    const [latest, statistics] = await Promise.all([
      this.client.latestDefinitionRows(),
      this.client.processStatisticsRows(),
    ])
    const counts = DefinitionReader.countsOf(statistics.items)
    const counted = statistics.cut
      ? latest.items.filter((row) =>
          counts.has(KeptVersions.processOf(row.bpmnProcessId, row.tenantId)),
        )
      : latest.items
    const cut = latest.cut || statistics.cut
    const [definitions, openIncidents] = await Promise.all([
      this.summaries(counted, counts),
      cut ? this.openIncidents() : undefined,
    ])
    return openIncidents === undefined
      ? { definitions, cut, listed: definitions.length > 0 }
      : { definitions, cut, listed: true, openIncidents }
  }

  async readNamed(bpmnProcessIds: readonly string[]): Promise<ClusterProcesses> {
    const named = await FewAtOnce.map(bpmnProcessIds, (bpmnProcessId) =>
      this.namedOf(bpmnProcessId),
    )
    const definitions = named.flat()
    return {
      definitions,
      cut: false,
      listed: definitions.length > 0 || (await this.listsAnyProcess()),
    }
  }

  async versions(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<VersionSummary[]> {
    const runs = await this.versionRuns(bpmnProcessId, tenantId)
    return FewAtOnce.map(runs, async (run) => ({
      ...run,
      ...(await this.incidentsOf({ processDefinitionKey: run.definition.id }, run.withIncident)),
    }))
  }

  async versionRuns(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<VersionRuns[]> {
    const [definitions, statistics] = await Promise.all([
      this.client.versionsOf(bpmnProcessId),
      this.client.versionStatistics(bpmnProcessId),
    ])
    const rows = new Map(statistics.map((row) => [row.key, row]))
    return definitions
      .filter(
        (definition) =>
          KeptVersions.kept(definition) && Tenants.same(definition.tenantId, tenantId),
      )
      .toSorted((left, right) => right.version - left.version)
      .map((definition) => {
        const row = rows.get(definition.key)
        const withIncident = row?.withIncident ?? 0
        return {
          definition: DefinitionRefs.of(definition),
          running: (row?.withoutIncident ?? 0) + withIncident,
          withIncident,
        }
      })
  }

  private async namedOf(bpmnProcessId: string): Promise<DefinitionSummary[]> {
    const [versions, statistics] = await Promise.all([
      this.client.versionsOf(bpmnProcessId),
      this.client.versionStatistics(bpmnProcessId),
    ])
    const tenants = new Map(versions.map((version) => [version.key, version.tenantId]))
    const counts = DefinitionReader.countsOf(
      statistics.map((row) => ({
        ...row,
        bpmnProcessId,
        tenantId: tenants.has(row.key) ? tenants.get(row.key) : row.tenantId,
      })),
    )
    const newest = KeptVersions.newestKept(versions)
    const shared = new Set(newest.length > 1 ? [bpmnProcessId] : [])
    return FewAtOnce.map(newest, (definition) => this.summaryOf(definition, counts, shared))
  }

  private async listsAnyProcess(): Promise<boolean> {
    const rows = await this.client.definitions((page) => page.some((row) => KeptVersions.kept(row)))
    return rows.cut || rows.items.some((row) => KeptVersions.kept(row))
  }

  private async summaries(
    latest: readonly DefinitionView[],
    counts: CountsOfProcesses,
  ): Promise<DefinitionSummary[]> {
    const newest = await this.kept.newestOf(latest)
    const shared = DefinitionReader.keysInSeveralTenants(newest)
    return FewAtOnce.map(newest, (definition) => this.summaryOf(definition, counts, shared))
  }

  private async summaryOf(
    definition: DefinitionView,
    counts: CountsOfProcesses,
    shared: ReadonlySet<string>,
  ): Promise<DefinitionSummary> {
    const process = KeptVersions.processOf(definition.bpmnProcessId, definition.tenantId)
    const instances = counts.get(process) ?? NO_INSTANCES
    return {
      latest: DefinitionRefs.of(definition),
      ...instances,
      ...(await this.incidentsOf(
        DefinitionReader.processFilter(definition, shared),
        instances.withIncident,
      )),
    }
  }

  private async openIncidents(): Promise<IncidentCount> {
    const found = await this.client.incidents({}, { limit: 0 })
    return found.capped ? { count: found.total, atLeast: true } : { count: found.total }
  }

  private async incidentsOf(filter: SearchFilter, withIncident: number): Promise<IncidentCounts> {
    if (withIncident === 0) {
      return NO_INCIDENTS
    }
    const found = await this.client.incidents(filter, { limit: 0 })
    return found.capped
      ? { incidents: found.total, incidentsAtLeast: true }
      : { incidents: found.total }
  }

  private static countsOf(statistics: readonly CountedRow[]): CountsOfProcesses {
    const counts = new Map<string, Counts>()
    for (const row of statistics) {
      const process = KeptVersions.processOf(row.bpmnProcessId, row.tenantId)
      const known = counts.get(process) ?? NO_INSTANCES
      counts.set(process, {
        running: known.running + row.withoutIncident + row.withIncident,
        withIncident: known.withIncident + row.withIncident,
      })
    }
    return counts
  }

  private static processFilter(
    definition: DefinitionView,
    shared: ReadonlySet<string>,
  ): SearchFilter {
    const process = { processDefinitionId: definition.bpmnProcessId }
    return shared.has(definition.bpmnProcessId)
      ? { ...process, tenantId: Tenants.clusterIdOf(Tenants.of(definition.tenantId)) }
      : process
  }

  private static keysInSeveralTenants(definitions: readonly DefinitionView[]): Set<string> {
    const seen = new Set<string>()
    const shared = new Set<string>()
    for (const { bpmnProcessId } of definitions) {
      if (seen.has(bpmnProcessId)) shared.add(bpmnProcessId)
      seen.add(bpmnProcessId)
    }
    return shared
  }
}
