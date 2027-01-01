import type {
  BpmnProcessId,
  BulkFailure,
  BulkOperation,
  CalledProcess,
  CallingVersion,
  DefinitionId,
  DefinitionSummary,
  ElementId,
  ElementStatistics,
  EngineInfo,
  Incident,
  IncidentCount,
  IncidentDetails,
  IncidentFilter,
  IncidentId,
  InstanceCount,
  InstanceDetail,
  InstanceFilter,
  InstanceId,
  InstanceSummary,
  JobCount,
  JobSummary,
  OpenTask,
  Page,
  PageRequest,
  ProcessRuntime,
  TaskCount,
  TaskFilter,
  TenantId,
  Variable,
  VariableConditionKind,
  VersionSummary,
} from "@miragon/pulse-engine-core"
import { C8Failures, type C8WordsOf } from "./c8-failures.js"
import { IncidentTexts } from "./mapping/incident-texts.js"
import { Keys } from "./mapping/keys.js"
import type { ClusterProcesses } from "./model/cluster-processes.js"
import type { JobFilter } from "./model/jobs.js"
import type { ReachedElements } from "./model/reached-elements.js"
import type { VersionRuns } from "./model/version-runs.js"
import type { ScannedPage } from "./model/scanned-incidents.js"
import type { CamundaTransport } from "./port/camunda-transport.js"
import type { CurrentCall } from "./port/current-call.js"
import { CalledProcessReader } from "./reading/called-process-reader.js"
import { DefinitionReader } from "./reading/definition-reader.js"
import { DefinitionRefsCache } from "./reading/definition-refs-cache.js"
import { Diagrams } from "./reading/diagrams.js"
import { ElementStatisticsReader } from "./reading/element-statistics-reader.js"
import { IncidentSearch } from "./reading/incident-search.js"
import { InstanceDetailReader } from "./reading/instance-detail-reader.js"
import { InstanceSearch } from "./reading/instance-search.js"
import { InstanceVariableReader } from "./reading/instance-variable-reader.js"
import { JobSearch } from "./reading/job-search.js"
import { OneCallClient } from "./reading/one-call-client.js"
import { ReachedElementsReader } from "./reading/reached-elements-reader.js"
import { SharedReads } from "./reading/shared-reads.js"
import { TaskSearch } from "./reading/task-search.js"
import { VariableNameReader } from "./reading/variable-name-reader.js"
import { VersionFloor } from "./reading/version-floor.js"
import { type CamundaClient, RestCamundaClient } from "./rest/index.js"

const PRODUCT = "Camunda 8"
const REFUSED_CONDITIONS: readonly VariableConditionKind[] = ["ordering", "date"]

export interface C8RuntimeOptions {
  readonly wordsOf: C8WordsOf
  readonly currentCall?: CurrentCall
}

interface C8Readers {
  readonly floor: VersionFloor
  readonly diagrams: Diagrams
  readonly definitions: DefinitionReader
  readonly statistics: ElementStatisticsReader
  readonly calls: CalledProcessReader
  readonly instances: InstanceSearch
  readonly reached: ReachedElementsReader
  readonly variableNames: VariableNameReader
  readonly details: InstanceDetailReader
  readonly variables: InstanceVariableReader
  readonly incidents: IncidentSearch
  readonly jobs: JobSearch
  readonly tasks: TaskSearch
}

interface C8Shares {
  readonly versions: SharedReads<undefined>
  readonly diagrams: SharedReads
  readonly refs: SharedReads
}

export class C8Runtime implements ProcessRuntime {
  private readonly readers: C8Readers

  private constructor(
    private readonly client: CamundaClient,
    private readonly shares: C8Shares,
    private readonly failures: C8Failures,
  ) {
    this.readers = C8Runtime.readersOf(client, shares, this)
  }

  static over(transport: CamundaTransport, options: C8RuntimeOptions): C8Runtime {
    const { currentCall } = options
    const client =
      currentCall === undefined
        ? new RestCamundaClient(transport)
        : new OneCallClient(transport, currentCall)
    const shares: C8Shares = {
      versions: new SharedReads<undefined>(),
      diagrams: new SharedReads(),
      refs: new SharedReads(),
    }
    return new C8Runtime(client, shares, new C8Failures(transport, options.wordsOf))
  }

  part(): C8Runtime {
    const client = this.client instanceof OneCallClient ? this.client.part() : this.client
    return new C8Runtime(client, this.shares, this.failures)
  }

  sharedSince(): number {
    return this.client instanceof OneCallClient ? this.client.sharedSince() : Infinity
  }

  refusedVariableConditions(): readonly VariableConditionKind[] {
    return REFUSED_CONDITIONS
  }

  describeEngine(): Promise<EngineInfo> {
    return this.read(async () => ({
      product: PRODUCT,
      version: await this.readers.floor.checked(),
    }))
  }

  listDefinitions(): Promise<readonly DefinitionSummary[]> {
    return this.read(() => this.readers.definitions.list())
  }

  readProcesses(bpmnProcessIds: readonly string[]): Promise<ClusterProcesses> {
    return this.read(() =>
      bpmnProcessIds.length === 0
        ? this.readers.definitions.read()
        : this.readers.definitions.readNamed(bpmnProcessIds),
    )
  }

  listVersions(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<readonly VersionSummary[]> {
    return this.read(() => this.readers.definitions.versions(bpmnProcessId, tenantId))
  }

  listVersionRuns(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<readonly VersionRuns[]> {
    return this.read(() => this.readers.definitions.versionRuns(bpmnProcessId, tenantId))
  }

  getDiagramXml(definitionId: DefinitionId): Promise<string | undefined> {
    return this.read(() => this.readers.diagrams.xml(definitionId))
  }

  getElementStatistics(definitionId: DefinitionId): Promise<readonly ElementStatistics[]> {
    return this.read(() => this.readers.statistics.read(definitionId))
  }

  getCalledProcesses(definition: CallingVersion): Promise<readonly CalledProcess[]> {
    return this.read(() => this.readers.calls.read(definition))
  }

  searchInstances(filter: InstanceFilter, page: PageRequest): Promise<Page<InstanceSummary>> {
    return this.read(() => this.readers.instances.search(filter, page))
  }

  countInstances(filter: InstanceFilter): Promise<InstanceCount> {
    return this.read(() => this.readers.instances.count(filter))
  }

  getReachedElements(
    instanceId: InstanceId,
    elementIds: readonly ElementId[],
  ): Promise<ReachedElements> {
    return this.read(() => this.readers.reached.read(instanceId, elementIds))
  }

  listVariableNames(definitionId: DefinitionId): Promise<readonly string[]> {
    return this.read(() => this.readers.variableNames.read(definitionId))
  }

  getInstanceDetail(instanceId: InstanceId): Promise<InstanceDetail | undefined> {
    return this.read(() => this.readers.details.read(instanceId))
  }

  getInstanceVariables(
    instanceId: InstanceId,
    name?: string,
  ): Promise<readonly Variable[] | undefined> {
    return this.read(() => this.readers.variables.read(instanceId, name))
  }

  searchIncidents(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>> {
    return this.read(() => this.readers.incidents.search(filter, page))
  }

  scanIncidents(filter: IncidentFilter, page: PageRequest): Promise<ScannedPage> {
    return this.read(() => this.readers.incidents.scan(filter, page))
  }

  countIncidents(filter: IncidentFilter): Promise<IncidentCount> {
    return this.read(() => this.readers.incidents.count(filter))
  }

  getIncident(incidentId: IncidentId): Promise<Incident | undefined> {
    return this.read(() => this.readers.incidents.get(incidentId))
  }

  getIncidentDetails(incidentId: IncidentId): Promise<IncidentDetails | undefined> {
    return this.read(async () => {
      const incident = Keys.isKey(incidentId) ? await this.client.incident(incidentId) : undefined
      return incident === undefined ? undefined : IncidentTexts.details(incident.message)
    })
  }

  searchJobs(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>> {
    return this.read(() => this.readers.jobs.search(filter, page))
  }

  countJobs(filter: JobFilter): Promise<JobCount> {
    return this.read(() => this.readers.jobs.count(filter))
  }

  searchOpenTasks(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    return this.read(() => this.readers.tasks.search(filter, page))
  }

  countOpenTasks(filter: TaskFilter): Promise<TaskCount> {
    return this.read(() => this.readers.tasks.count(filter))
  }

  getBulkOperation(): Promise<BulkOperation | undefined> {
    return Promise.resolve(undefined)
  }

  getBulkFailures(): Promise<readonly BulkFailure[]> {
    return Promise.resolve([])
  }

  private async read<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      await this.readers.floor.checked()
      return await work()
    } catch (error: unknown) {
      throw this.failures.errorOf(error)
    }
  }

  private static readersOf(client: CamundaClient, shares: C8Shares, part: object): C8Readers {
    const diagrams = new Diagrams(client, shares.diagrams, part)
    const refs = new DefinitionRefsCache(client, shares.refs, part)
    return {
      floor: new VersionFloor(client, shares.versions, part),
      diagrams,
      definitions: new DefinitionReader(client),
      statistics: new ElementStatisticsReader(client, diagrams),
      calls: new CalledProcessReader(client, diagrams),
      instances: new InstanceSearch(client, refs),
      reached: new ReachedElementsReader(client),
      variableNames: new VariableNameReader(client),
      details: new InstanceDetailReader(client, diagrams),
      variables: new InstanceVariableReader(client),
      incidents: new IncidentSearch(client, refs),
      jobs: new JobSearch(client, refs),
      tasks: new TaskSearch(client),
    }
  }
}
