/**
 * Every read of the engine contract (`ProcessRuntime` of @miragon/pulse-engine-core) for an engine
 * of the Camunda 7 REST family, over a surface's `EnginePort`: one reader per question. A failure
 * c7-core words itself (an unusable answer, an id no engine assigns) is a `RuntimeError` and passes
 * as it is; every other error, its wire's, goes through the surface's `failureOf`, so each surface
 * keeps its own words for its wire's failures. It answers every variable condition, so it refuses
 * none (no `refusedVariableConditions`).
 */

import {
  RuntimeError,
  type BpmnProcessId,
  type BulkFailure,
  type BulkOperation,
  type BulkOperationId,
  type CalledProcess,
  type CallingVersion,
  type DefinitionId,
  type DefinitionSummary,
  type ElementStatistics,
  type EngineInfo,
  type Incident,
  type IncidentCount,
  type IncidentDetails,
  type IncidentFilter,
  type IncidentId,
  type InstanceCount,
  type InstanceDetail,
  type InstanceFilter,
  type InstanceId,
  type InstanceSummary,
  type JobCount,
  type JobFilter,
  type JobSummary,
  type MigrationCheck,
  type MigrationPlan,
  type OpenTask,
  type Page,
  type PageRequest,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  type TenantId,
  type Variable,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import type { EnginePort } from "../port.js"
import { BulkOperationReader } from "./bulk-operation-reader.js"
import { CalledProcessReader } from "./called-process-reader.js"
import { DefinitionReader } from "./definition-reader.js"
import { type DiagramRead, diagramReadOf } from "./definition-rows.js"
import {
  ElementStatisticsReader,
  type ElementStatisticsWithFailedJobs,
} from "./element-statistics-reader.js"
import { EngineReader } from "./engine-reader.js"
import { IncidentDetailsReader } from "./incident-details-reader.js"
import { IncidentReader } from "./incident-reader.js"
import { IncidentSearch } from "./incident-search.js"
import { InstanceDetailReader, type InstanceDetailWithCauses } from "./instance-detail-reader.js"
import { InstanceSearch } from "./instance-search.js"
import { InstanceVariableReader } from "./instance-variable-reader.js"
import { JobSearch } from "./job-search.js"
import { MigrationReader } from "./migration-reader.js"
import type { IncidentWithRow } from "./root-incidents.js"
import { RunningFinder, type RunningFinds } from "./running-finder.js"
import { TaskReader } from "./task-reader.js"
import { VariableNameReader } from "./variable-name-reader.js"
import type { WithIncidentCounting } from "./with-incident-per-version.js"

/** How a surface takes part in the runtime's reads. */
export interface C7RuntimeOptions {
  /**
   * The contract's failure of an error that is no `RuntimeError`, such as a failure of the
   * surface's wire, in the surface's words.
   */
  readonly failureOf: (error: unknown) => RuntimeError
  /**
   * The surface's read of the BPMN XML a version was deployed with, where it keeps the diagrams it
   * read (the MCP server's one XML cache): undefined for a version the engine does not know. Every
   * read of a diagram goes through it (`getDiagramXml`, the processes a version calls, the call
   * activities of its element statistics); without it each reads over the port.
   */
  readonly diagramXml?: DiagramRead
  /**
   * The most instance ids one request to the history's instances carries, 500 without it
   * (`HISTORY_ID_CHUNK`): a search or count over more, such as the instances with an incident in
   * a scope, sends them in chunks of it. An engine suite sets a small one, so the chunked reads
   * meet the laws on the few instances of its world.
   */
  readonly historyIdChunk?: number
  /**
   * The most instances a count by variable conditions reads before it is a lower bound
   * (`InstanceSearch`, `VARIABLE_COUNT_MOST` for a surface that serves many callers): one row read
   * past it first, and no count where the history holds it. Exact without it.
   */
  readonly variableCountMost?: number
  /**
   * How the processes and a process's versions count "with incident" per version
   * (`withIncidentPerVersion`): the rows of a page of the instances with an open incident, 500
   * without it, and the path past a full first page, the rest of the listing or one count per
   * version that runs an instance, the one that sends fewer requests without it. An engine suite
   * sets a page of one and each path in turn, so both meet the laws on the few instances of its
   * world.
   */
  readonly withIncidentCounting?: WithIncidentCounting
}

interface C7Readers {
  readonly engine: EngineReader
  readonly definitions: DefinitionReader
  readonly statistics: ElementStatisticsReader
  readonly calls: CalledProcessReader
  readonly instances: InstanceSearch
  readonly variableNames: VariableNameReader
  readonly instanceDetails: InstanceDetailReader
  readonly instanceVariables: InstanceVariableReader
  readonly incidents: IncidentSearch
  readonly incident: IncidentReader
  readonly incidentDetails: IncidentDetailsReader
  readonly jobs: JobSearch
  readonly tasks: TaskReader
  readonly bulkOperations: BulkOperationReader
  readonly migrations: MigrationReader
  readonly running: RunningFinder
}

/** The reads of the engine contract over the port of an engine of the Camunda 7 REST family. */
export class C7Runtime implements ProcessRuntime {
  private constructor(
    private readonly readers: C7Readers,
    private readonly options: C7RuntimeOptions,
  ) {}

  /** The runtime over `port`, a surface's wire whose failures `options.failureOf` words. */
  static over(port: EnginePort, options: C7RuntimeOptions): C7Runtime {
    const diagram = diagramReadOf(port, options.diagramXml)
    const definitions = new DefinitionReader(port, diagram, options.withIncidentCounting)
    return new C7Runtime(
      {
        engine: new EngineReader(port),
        definitions,
        statistics: new ElementStatisticsReader(port, diagram),
        calls: new CalledProcessReader(port, diagram),
        instances: new InstanceSearch(port, options.historyIdChunk, options.variableCountMost),
        variableNames: new VariableNameReader(port),
        instanceDetails: new InstanceDetailReader(port),
        instanceVariables: new InstanceVariableReader(port),
        incidents: new IncidentSearch(port, definitions),
        incident: new IncidentReader(port, definitions),
        incidentDetails: new IncidentDetailsReader(port),
        jobs: new JobSearch(port, definitions),
        tasks: new TaskReader(port, definitions),
        bulkOperations: new BulkOperationReader(port),
        migrations: new MigrationReader(port),
        running: new RunningFinder(port),
      },
      options,
    )
  }

  describeEngine(): Promise<EngineInfo> {
    return this.answered(() => this.readers.engine.describe())
  }

  listDefinitions(): Promise<readonly DefinitionSummary[]> {
    return this.answered(() => this.readers.definitions.list())
  }

  listVersions(
    bpmnProcessId: BpmnProcessId,
    tenantId: TenantId | null,
  ): Promise<readonly VersionSummary[]> {
    return this.answered(() => this.readers.definitions.versions(bpmnProcessId, tenantId))
  }

  getDiagramXml(definitionId: DefinitionId): Promise<string | undefined> {
    return this.answered(() => this.readers.definitions.diagramXml(definitionId))
  }

  getElementStatistics(definitionId: DefinitionId): Promise<readonly ElementStatistics[]> {
    return this.answered(() => this.readers.statistics.of(definitionId))
  }

  /**
   * Beyond the contract: the counts of `getElementStatistics` with each element's jobs without
   * retries, from the same one statistics read, for the MCP server's process flow ("Running").
   */
  getElementStatisticsWithFailedJobs(
    definitionId: DefinitionId,
  ): Promise<readonly ElementStatisticsWithFailedJobs[]> {
    return this.answered(() => this.readers.statistics.withFailedJobs(definitionId))
  }

  getCalledProcesses(definition: CallingVersion): Promise<readonly CalledProcess[]> {
    return this.answered(() => this.readers.calls.read(definition))
  }

  searchInstances(filter: InstanceFilter, page: PageRequest): Promise<Page<InstanceSummary>> {
    return this.answered(() => this.readers.instances.search(filter, page))
  }

  countInstances(filter: InstanceFilter): Promise<InstanceCount> {
    return this.answered(() => this.readers.instances.count(filter))
  }

  listVariableNames(definitionId: DefinitionId): Promise<readonly string[]> {
    return this.answered(() => this.readers.variableNames.names(definitionId))
  }

  getInstanceDetail(instanceId: InstanceId): Promise<InstanceDetail | undefined> {
    return this.answered(() => this.readers.instanceDetails.read(instanceId))
  }

  /**
   * The variables of the instance's own scope, every value whole, from the runtime while it runs
   * and from the history once it ended; with `name` that one alone (`InstanceVariableReader`).
   */
  getInstanceVariables(
    instanceId: InstanceId,
    name?: string,
  ): Promise<readonly Variable[] | undefined> {
    return this.answered(() => this.readers.instanceVariables.read(instanceId, name))
  }

  /**
   * Beyond the contract: the detail of `getInstanceDetail` with the cause of each of its root
   * incidents as the cockpit's cause view takes it, from the same reads, for the web app's
   * instance screen (every incident of a card's cause).
   */
  getInstanceDetailWithCauses(
    instanceId: InstanceId,
  ): Promise<InstanceDetailWithCauses | undefined> {
    return this.answered(() => this.readers.instanceDetails.readWithCauses(instanceId))
  }

  /**
   * Beyond the contract: the running instances with `text` as their id or exact business key (up
   * to `most` by the key), read from the runtime, for the web app's search on an engine whose
   * history misses running instances; the instance lists never read it.
   */
  findRunning(text: string, most: number): Promise<RunningFinds> {
    return this.answered(() => this.readers.running.find(text, most))
  }

  searchIncidents(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>> {
    return this.answered(() => this.readers.incidents.search(filter, page))
  }

  /**
   * Beyond the contract: the page of `searchIncidents`, from the same reads, each incident with
   * the engine's row it was read from (the timestamp as the engine wrote it, a multi-instance
   * body's own id, the configuration a recovery names), for the MCP server's page of an
   * activity's incidents; where `definitionIds` names the versions of one process (a key in one
   * tenant whose key holds others), of those alone, each searched by its id as the filter's
   * version, so the engine reads no other tenant's incidents, and the cursor names each version's
   * places.
   */
  searchIncidentsWithRows(
    filter: IncidentFilter,
    page: PageRequest,
    definitionIds?: readonly string[],
  ): Promise<Page<IncidentWithRow>> {
    return this.answered(() => this.readers.incidents.searchWithRows(filter, page, definitionIds))
  }

  countIncidents(filter: IncidentFilter): Promise<IncidentCount> {
    return this.answered(() => this.readers.incidents.count(filter))
  }

  getIncident(incidentId: IncidentId): Promise<Incident | undefined> {
    return this.answered(() => this.readers.incident.read(incidentId))
  }

  getIncidentDetails(incidentId: IncidentId): Promise<IncidentDetails | undefined> {
    return this.answered(() => this.readers.incidentDetails.read(incidentId))
  }

  /**
   * A page of the jobs of the engine's job executor `filter` finds (external tasks are none),
   * without retries first and then by id, paged by offset; a read that names no process, version,
   * element or instance also holds the jobs outside any process instance, which name none
   * (`JobSearch`).
   */
  searchJobs(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>> {
    return this.answered(() => this.readers.jobs.search(filter, page))
  }

  /**
   * How many jobs `searchJobs` lists for `filter`, exact, but for a process or a version a lower
   * bound once its message jobs pass 5,000 (`JobSearch`).
   */
  countJobs(filter: JobFilter): Promise<JobCount> {
    return this.answered(() => this.readers.jobs.count(filter))
  }

  /**
   * A page of the open user tasks `filter` finds, active and suspended, oldest first, then by id,
   * paged by offset; a read that names no process, version, element or instance also holds the
   * tasks outside any process instance, which name none (`TaskReader`).
   */
  searchOpenTasks(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    return this.answered(() => this.readers.tasks.search(filter, page))
  }

  /**
   * How many open user tasks `searchOpenTasks` lists for `filter`, exact, but for an element alone
   * a lower bound past 5,000 (`TaskReader`).
   */
  countOpenTasks(filter: TaskFilter): Promise<TaskCount> {
    return this.answered(() => this.readers.tasks.count(filter))
  }

  getBulkOperation(bulkOperationId: BulkOperationId): Promise<BulkOperation | undefined> {
    return this.answered(() => this.readers.bulkOperations.read(bulkOperationId))
  }

  getBulkFailures(bulkOperationId: BulkOperationId): Promise<readonly BulkFailure[]> {
    return this.answered(() => this.readers.bulkOperations.failures(bulkOperationId))
  }

  proposeMigration(source: DefinitionId, target: DefinitionId): Promise<MigrationPlan> {
    return this.answered(() => this.readers.migrations.proposal(source, target))
  }

  checkMigration(plan: MigrationPlan): Promise<MigrationCheck> {
    return this.answered(() => this.readers.migrations.check(plan))
  }

  private async answered<Result>(read: () => Promise<Result>): Promise<Result> {
    try {
      return await read()
    } catch (error: unknown) {
      throw RuntimeError.is(error) ? error : this.options.failureOf(error)
    }
  }
}
