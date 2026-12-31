import type {
  BulkCancellations,
  IncidentRetries,
  InstanceCancellations,
  InstanceMigrations,
  TokenMoves,
  VariableChanges,
} from "../../ports/process-commands.js"
import type {
  CommandConformanceCase,
  IncidentRetryWorld,
  InstanceCancelWorld,
  PrepareCommandHarness,
  VariableChangeWorld,
} from "./command-harness.js"
import type { ConformanceCase } from "./conformance-case.js"
import type { PrepareHarness } from "./harness.js"
import type { JobConformanceCase, PrepareJobHarness } from "./job-harness.js"
import type { PrepareTenantHarness, TenantConformanceCase } from "./tenant-harness.js"
import { BULK_CANCELLATION_LAWS } from "./laws/bulk-laws.js"
import { CALL_LAWS } from "./laws/call-laws.js"
import { INSTANCE_CANCELLATION_LAWS } from "./laws/cancel-laws.js"
import { INCIDENT_RETRY_LAWS, VARIABLE_CHANGE_LAWS } from "./laws/command-laws.js"
import { DEFINITION_LAWS } from "./laws/definition-laws.js"
import { DETAIL_LAWS } from "./laws/detail-laws.js"
import { DETAIL_LIST_LAWS } from "./laws/detail-list-laws.js"
import { DETAIL_JOB_LAWS } from "./laws/detail-job-laws.js"
import { DETAIL_TASK_LAWS } from "./laws/detail-task-laws.js"
import { ENGINE_LAWS } from "./laws/engine-laws.js"
import { INCIDENT_FILTER_LAWS } from "./laws/incident-filter-laws.js"
import { INCIDENT_LAWS } from "./laws/incident-laws.js"
import { INCIDENT_WINDOW_LAWS } from "./laws/incident-window-laws.js"
import { INSTANCE_LAWS } from "./laws/instance-laws.js"
import { INSTANCE_VARIABLE_LAWS } from "./laws/instance-variable-laws.js"
import { INSTANCE_WINDOW_LAWS } from "./laws/instance-window-laws.js"
import { JOB_LAWS } from "./laws/job-laws.js"
import { JOB_WORLD_LAWS } from "./laws/job-world-laws.js"
import { INSTANCE_MIGRATION_LAWS, MIGRATION_STOP_LAWS } from "./laws/migration-laws.js"
import { MIGRATION_PLAN_LAWS } from "./laws/migration-plan-laws.js"
import { TOKEN_MOVE_LAWS } from "./laws/move-laws.js"
import { INSTANCE_PAGE_LAWS, PAGE_LAWS } from "./laws/page-laws.js"
import { TASK_ASSIGNEE_LAWS } from "./laws/task-assignee-laws.js"
import { TASK_LAWS } from "./laws/task-laws.js"
import { TENANT_CAUSE_LAWS } from "./laws/tenant-cause-laws.js"
import { TENANT_FILTER_LAWS } from "./laws/tenant-filter-laws.js"
import { TENANT_LAWS } from "./laws/tenant-laws.js"
import { VARIABLE_LAWS } from "./laws/variable-laws.js"
import { VERDICT_LAWS } from "./laws/verdict-laws.js"

export type TestRunner = (name: string, body: () => Promise<void>) => unknown

interface Law<Harness> {
  readonly name: string
  run(harness: Harness): Promise<void>
}

export class ConformanceKit {
  constructor(private readonly test: TestRunner) {}

  static runtimeLaws(): readonly ConformanceCase[] {
    return [
      ...ENGINE_LAWS,
      ...DEFINITION_LAWS,
      ...CALL_LAWS,
      ...INSTANCE_LAWS,
      ...INSTANCE_WINDOW_LAWS,
      ...VARIABLE_LAWS,
      ...DETAIL_LAWS,
      ...DETAIL_LIST_LAWS,
      ...DETAIL_TASK_LAWS,
      ...DETAIL_JOB_LAWS,
      ...INSTANCE_VARIABLE_LAWS,
      ...INCIDENT_LAWS,
      ...INCIDENT_FILTER_LAWS,
      ...INCIDENT_WINDOW_LAWS,
      ...JOB_LAWS,
      ...TASK_LAWS,
      ...TASK_ASSIGNEE_LAWS,
      ...VERDICT_LAWS,
      ...PAGE_LAWS,
      ...MIGRATION_PLAN_LAWS,
    ]
  }

  static instanceLaws(): readonly ConformanceCase[] {
    return [...INSTANCE_LAWS, ...INSTANCE_WINDOW_LAWS, ...VARIABLE_LAWS, ...INSTANCE_PAGE_LAWS]
  }

  static commandLaws(): readonly CommandConformanceCase[] {
    return [
      ...INCIDENT_RETRY_LAWS,
      ...VARIABLE_CHANGE_LAWS,
      ...TOKEN_MOVE_LAWS,
      ...BULK_CANCELLATION_LAWS,
      ...INSTANCE_MIGRATION_LAWS,
      ...MIGRATION_STOP_LAWS,
    ]
  }

  static incidentRetryLaws(): readonly CommandConformanceCase<
    IncidentRetries,
    IncidentRetryWorld
  >[] {
    return INCIDENT_RETRY_LAWS
  }

  static variableChangeLaws(): readonly CommandConformanceCase<
    VariableChanges,
    VariableChangeWorld
  >[] {
    return VARIABLE_CHANGE_LAWS
  }

  static instanceCancellationLaws(): readonly CommandConformanceCase<
    InstanceCancellations,
    InstanceCancelWorld
  >[] {
    return INSTANCE_CANCELLATION_LAWS
  }

  static tokenMoveLaws(): readonly CommandConformanceCase<TokenMoves>[] {
    return TOKEN_MOVE_LAWS
  }

  static bulkCancellationLaws(): readonly CommandConformanceCase<BulkCancellations>[] {
    return BULK_CANCELLATION_LAWS
  }

  static instanceMigrationLaws(): readonly CommandConformanceCase<InstanceMigrations>[] {
    return INSTANCE_MIGRATION_LAWS
  }

  static migrationStopLaws(): readonly CommandConformanceCase<
    InstanceMigrations & BulkCancellations
  >[] {
    return MIGRATION_STOP_LAWS
  }

  static tenantLaws(): readonly TenantConformanceCase[] {
    return [...TENANT_LAWS, ...TENANT_FILTER_LAWS, ...TENANT_CAUSE_LAWS]
  }

  static jobLaws(): readonly JobConformanceCase[] {
    return JOB_WORLD_LAWS
  }

  registerRuntimeLaws(
    prepare: PrepareHarness,
    laws: readonly ConformanceCase[] = ConformanceKit.runtimeLaws(),
  ): void {
    this.register(laws, prepare)
  }

  registerCommandLaws(prepare: PrepareCommandHarness): void {
    this.register(ConformanceKit.commandLaws(), prepare)
  }

  registerIncidentRetryLaws(
    prepare: PrepareCommandHarness<IncidentRetries, IncidentRetryWorld>,
  ): void {
    this.register(ConformanceKit.incidentRetryLaws(), prepare)
  }

  registerVariableChangeLaws(
    prepare: PrepareCommandHarness<VariableChanges, VariableChangeWorld>,
    laws: readonly CommandConformanceCase<
      VariableChanges,
      VariableChangeWorld
    >[] = ConformanceKit.variableChangeLaws(),
  ): void {
    this.register(laws, prepare)
  }

  registerInstanceCancellationLaws(
    prepare: PrepareCommandHarness<InstanceCancellations, InstanceCancelWorld>,
  ): void {
    this.register(ConformanceKit.instanceCancellationLaws(), prepare)
  }

  registerTokenMoveLaws(prepare: PrepareCommandHarness<TokenMoves>): void {
    this.register(ConformanceKit.tokenMoveLaws(), prepare)
  }

  registerBulkCancellationLaws(prepare: PrepareCommandHarness<BulkCancellations>): void {
    this.register(ConformanceKit.bulkCancellationLaws(), prepare)
  }

  registerInstanceMigrationLaws(prepare: PrepareCommandHarness<InstanceMigrations>): void {
    this.register(ConformanceKit.instanceMigrationLaws(), prepare)
  }

  registerMigrationStopLaws(
    prepare: PrepareCommandHarness<InstanceMigrations & BulkCancellations>,
  ): void {
    this.register(ConformanceKit.migrationStopLaws(), prepare)
  }

  registerTenantLaws(prepare: PrepareTenantHarness): void {
    this.register(ConformanceKit.tenantLaws(), prepare)
  }

  registerJobLaws(prepare: PrepareJobHarness): void {
    this.register(ConformanceKit.jobLaws(), prepare)
  }

  private register<Harness>(laws: readonly Law<Harness>[], prepare: () => Promise<Harness>): void {
    let prepared: Promise<Harness> | undefined
    for (const law of laws) {
      this.test(`conformance: ${law.name}`, async () => {
        prepared ??= prepare()
        await law.run(await prepared)
      })
    }
  }
}
