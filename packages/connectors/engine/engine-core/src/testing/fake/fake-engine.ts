import type { BulkFailure, BulkOperation } from "../../model/bulk-operations.js"
import type {
  BpmnProcessId,
  BulkOperationId,
  DefinitionId,
  IncidentId,
  InstanceId,
  TenantId,
} from "../../model/ids.js"
import type { MigrationCheck, MigrationPlan } from "../../model/migrations.js"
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
} from "../../model/queries.js"
import type {
  CalledInstance,
  CalledProcess,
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
} from "../../model/read-models.js"
import type {
  InstanceCancellations,
  ProcessCommands,
  TokenMove,
  VariableChange,
} from "../../ports/process-commands.js"
import type { CallingVersion, ProcessRuntime } from "../../ports/process-runtime.js"
import { FakeBulkWork, type FakeSubmission } from "./fake-bulk-work.js"
import type { FakeDefinition, FakeEngineState, FakeInstance } from "./fake-engine-state.js"
import { FakeJobs } from "./fake-jobs.js"
import { FakeMigration } from "./fake-migration.js"
import { FakeMove } from "./fake-move.js"
import { FakeQueries } from "./fake-queries.js"
import { FakeTasks } from "./fake-tasks.js"
import { FakeTransitions } from "./fake-transitions.js"

export class FakeEngine implements ProcessRuntime, ProcessCommands, InstanceCancellations {
  constructor(private state: FakeEngineState) {}

  describeEngine(): Promise<EngineInfo> {
    return Promise.resolve(this.state.engine)
  }

  listDefinitions(): Promise<readonly DefinitionSummary[]> {
    return Promise.resolve(this.definitionSummaries())
  }

  listVersions(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<readonly VersionSummary[]> {
    return Promise.resolve(this.versionsOf(bpmnProcessId, tenantId))
  }

  getDiagramXml(definitionId: DefinitionId): Promise<string | undefined> {
    return Promise.resolve(
      this.state.definitions.find((definition) => definition.ref.id === definitionId)?.xml,
    )
  }

  getElementStatistics(definitionId: DefinitionId): Promise<readonly ElementStatistics[]> {
    return Promise.resolve(this.queries().elementStatistics(definitionId))
  }

  getCalledProcesses({ id, tenantId }: CallingVersion): Promise<readonly CalledProcess[]> {
    const caller = this.state.definitions.find((definition) => definition.ref.id === id)
    return Promise.resolve(
      (caller?.calls ?? []).map((call) => {
        const latest = this.versionsOf(call.bpmnProcessId, tenantId)[0]?.definition
        const called = { ...call, tenantId }
        return latest === undefined ? called : { ...called, definition: latest }
      }),
    )
  }

  listVariableNames(definitionId: DefinitionId): Promise<readonly string[]> {
    const held = new Map<string, number>()
    for (const instance of this.state.instances) {
      if (instance.summary.definition.id === definitionId) {
        for (const name of new Set(instance.variables.map((variable) => variable.name))) {
          held.set(name, (held.get(name) ?? 0) + 1)
        }
      }
    }
    return Promise.resolve(
      [...held]
        .sort(([name, count], [other, otherCount]) => otherCount - count || (name < other ? -1 : 1))
        .map(([name]) => name),
    )
  }

  searchInstances(filter: InstanceFilter, page: PageRequest): Promise<Page<InstanceSummary>> {
    return Promise.resolve(FakeQueries.pageOf(this.queries().instances(filter), page))
  }

  countInstances(filter: InstanceFilter): Promise<InstanceCount> {
    return Promise.resolve({ count: this.queries().instances(filter).length })
  }

  getInstanceDetail(instanceId: InstanceId): Promise<InstanceDetail | undefined> {
    return Promise.resolve(this.instanceDetail(instanceId))
  }

  getInstanceVariables(
    instanceId: InstanceId,
    name?: string,
  ): Promise<readonly Variable[] | undefined> {
    const instance = this.state.instances.find((candidate) => candidate.summary.id === instanceId)
    return Promise.resolve(
      instance?.variables.filter(
        (variable) =>
          variable.scope.kind === "instance" && (name === undefined || variable.name === name),
      ),
    )
  }

  searchIncidents(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>> {
    return Promise.resolve(FakeQueries.pageOf(this.queries().incidents(filter), page))
  }

  countIncidents(filter: IncidentFilter): Promise<IncidentCount> {
    return Promise.resolve({ count: this.queries().incidents(filter).length })
  }

  getIncident(incidentId: IncidentId): Promise<Incident | undefined> {
    return Promise.resolve(
      this.state.incidents.find(({ incident }) => incident.id === incidentId)?.incident,
    )
  }

  getIncidentDetails(incidentId: IncidentId): Promise<IncidentDetails | undefined> {
    return Promise.resolve(
      this.state.incidents.find(({ incident }) => incident.id === incidentId)?.fullDetails,
    )
  }

  searchJobs(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>> {
    return Promise.resolve(FakeQueries.pageOf(new FakeJobs(this.state).matching(filter), page))
  }

  countJobs(filter: JobFilter): Promise<JobCount> {
    return Promise.resolve({ count: new FakeJobs(this.state).matching(filter).length })
  }

  searchOpenTasks(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    return Promise.resolve(FakeQueries.pageOf(new FakeTasks(this.state).matching(filter), page))
  }

  countOpenTasks(filter: TaskFilter): Promise<TaskCount> {
    return Promise.resolve({ count: new FakeTasks(this.state).matching(filter).length })
  }

  retryIncident(incidentId: IncidentId): Promise<void> {
    return this.apply(() => new FakeTransitions(this.state).retried(incidentId))
  }

  setVariable(instanceId: InstanceId, change: VariableChange): Promise<void> {
    return this.apply(() => new FakeTransitions(this.state).withVariable(instanceId, change))
  }

  cancelInstance(instanceId: InstanceId, reason: string): Promise<void> {
    return this.apply(() => new FakeTransitions(this.state).cancelledOne(instanceId, reason))
  }

  moveToken(instanceId: InstanceId, move: TokenMove): Promise<void> {
    return this.apply(() => new FakeMove(this.state).moved(instanceId, move))
  }

  getBulkOperation(bulkOperationId: BulkOperationId): Promise<BulkOperation | undefined> {
    this.state = new FakeBulkWork(this.state).progressed(bulkOperationId)
    return Promise.resolve(new FakeBulkWork(this.state).operation(bulkOperationId))
  }

  getBulkFailures(bulkOperationId: BulkOperationId): Promise<readonly BulkFailure[]> {
    return Promise.resolve(new FakeBulkWork(this.state).failures(bulkOperationId))
  }

  proposeMigration(source: DefinitionId, target: DefinitionId): Promise<MigrationPlan> {
    return this.attempt(() => new FakeMigration(this.state).proposal(source, target))
  }

  checkMigration(plan: MigrationPlan): Promise<MigrationCheck> {
    return this.attempt(() => new FakeMigration(this.state).check(plan))
  }

  cancelInstances(instanceIds: readonly InstanceId[]): Promise<BulkOperationId> {
    return this.submit(() => new FakeBulkWork(this.state).submitted(instanceIds))
  }

  migrateInstances(
    plan: MigrationPlan,
    instanceIds: readonly InstanceId[],
  ): Promise<BulkOperationId> {
    return this.submit(() => new FakeBulkWork(this.state).submittedMigration(plan, instanceIds))
  }

  stopBulkOperation(bulkOperationId: BulkOperationId): Promise<void> {
    return this.apply(() => new FakeBulkWork(this.state).stopped(bulkOperationId))
  }

  private queries(): FakeQueries {
    return new FakeQueries(this.state)
  }

  private submit(next: () => FakeSubmission): Promise<BulkOperationId> {
    return this.attempt(() => {
      const submission = next()
      this.state = submission.state
      return submission.id
    })
  }

  private apply(next: () => FakeEngineState): Promise<void> {
    return this.attempt(() => {
      this.state = next()
    })
  }

  private attempt<Result>(work: () => Result): Promise<Result> {
    try {
      return Promise.resolve(work())
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }

  private versionSummary(definition: FakeDefinition): VersionSummary {
    const running = this.queries().instances({
      definitionId: definition.ref.id,
      lifecycle: "running",
    })
    return {
      definition: definition.ref,
      running: running.length,
      withIncident: running.filter((instance) => instance.hasIncident).length,
      incidents: this.queries().incidents({ definitionId: definition.ref.id }).length,
    }
  }

  private versionsOf(bpmnProcessId: BpmnProcessId, tenantId: TenantId | null): VersionSummary[] {
    return this.state.definitions
      .filter(({ ref }) => ref.bpmnProcessId === bpmnProcessId && ref.tenantId === tenantId)
      .sort((left, right) => right.ref.version - left.ref.version)
      .map((definition) => this.versionSummary(definition))
  }

  private definitionSummaries(): DefinitionSummary[] {
    const processes = new Map(
      this.state.definitions.map(({ ref }) => [
        JSON.stringify([ref.bpmnProcessId, ref.tenantId]),
        { bpmnProcessId: ref.bpmnProcessId, tenantId: ref.tenantId },
      ]),
    )
    return [...processes.values()].flatMap(({ bpmnProcessId, tenantId }) => {
      const versions = this.versionsOf(bpmnProcessId, tenantId)
      const latest = versions[0]
      if (latest === undefined) {
        return []
      }
      return [
        {
          latest: latest.definition,
          running: versions.reduce((sum, version) => sum + version.running, 0),
          withIncident: versions.reduce((sum, version) => sum + version.withIncident, 0),
          incidents: versions.reduce((sum, version) => sum + version.incidents, 0),
        },
      ]
    })
  }

  private instanceDetail(instanceId: InstanceId): InstanceDetail | undefined {
    const instance = this.state.instances.find((candidate) => candidate.summary.id === instanceId)
    if (instance === undefined) {
      return undefined
    }
    const descendants = this.queries().descendantsOf(instanceId)
    const treeIds = new Set([instanceId, ...descendants.map((child) => child.summary.id)])
    const tasks = new FakeTasks(this.state)
    return {
      instance: instance.summary,
      path: instance.path ?? [],
      waitStates: [instance, ...descendants]
        .filter((member) => FakeQueries.isRunning(member.summary))
        .flatMap((member) => FakeJobs.named(member, tasks.waitsOf(member))),
      incidents: this.state.incidents
        .filter(({ incident }) => treeIds.has(incident.instanceId))
        .map(({ incident, fullDetails }) => ({ ...incident, details: fullDetails })),
      calledInstances: descendants.map((child) => this.calledInstanceOf(child, instanceId)),
      variables: instance.variables,
      truncated: { path: false, incidents: false, waitStates: false, variables: false },
    }
  }

  private calledInstanceOf(child: FakeInstance, rootId: InstanceId): CalledInstance {
    return {
      id: child.summary.id,
      parentInstanceId: child.summary.parentInstanceId ?? rootId,
      bpmnProcessId: child.summary.definition.bpmnProcessId,
      tenantId: child.summary.definition.tenantId,
      state: child.summary.state,
      ...(child.calledFromElementId === undefined
        ? {}
        : { calledFromElementId: child.calledFromElementId }),
    }
  }
}
