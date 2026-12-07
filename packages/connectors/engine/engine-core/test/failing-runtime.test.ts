import { describe, expect, test } from "vitest"
import {
  BpmnProcessId,
  BulkOperationId,
  DefinitionId,
  IncidentId,
  InstanceId,
  RuntimeError,
  FailingRuntime,
  type ProcessRuntime,
} from "../src/index.js"

type Call = (runtime: ProcessRuntime) => Promise<unknown>

const EVERY_METHOD: Readonly<
  Record<Exclude<keyof ProcessRuntime, "refusedVariableConditions">, Call>
> = {
  describeEngine: (runtime) => runtime.describeEngine(),
  listDefinitions: (runtime) => runtime.listDefinitions(),
  listVersions: (runtime) => runtime.listVersions(BpmnProcessId("order"), null),
  getDiagramXml: (runtime) => runtime.getDiagramXml(DefinitionId("order:1")),
  getElementStatistics: (runtime) => runtime.getElementStatistics(DefinitionId("order:1")),
  getCalledProcesses: (runtime) =>
    runtime.getCalledProcesses({ id: DefinitionId("order:1"), tenantId: null }),
  searchInstances: (runtime) => runtime.searchInstances({}, { limit: 1 }),
  listVariableNames: (runtime) => runtime.listVariableNames(DefinitionId("order:1")),
  countInstances: (runtime) => runtime.countInstances({}),
  getInstanceDetail: (runtime) => runtime.getInstanceDetail(InstanceId("instance")),
  getInstanceVariables: (runtime) => runtime.getInstanceVariables(InstanceId("instance"), "route"),
  searchIncidents: (runtime) => runtime.searchIncidents({}, { limit: 1 }),
  countIncidents: (runtime) => runtime.countIncidents({}),
  getIncident: (runtime) => runtime.getIncident(IncidentId("incident")),
  getIncidentDetails: (runtime) => runtime.getIncidentDetails(IncidentId("incident")),
  searchJobs: (runtime) => runtime.searchJobs({ withoutRetries: true }, { limit: 1 }),
  countJobs: (runtime) => runtime.countJobs({ withoutRetries: true }),
  searchOpenTasks: (runtime) => runtime.searchOpenTasks({}, { limit: 1 }),
  countOpenTasks: (runtime) => runtime.countOpenTasks({}),
  getBulkOperation: (runtime) => runtime.getBulkOperation(BulkOperationId("bulk")),
  getBulkFailures: (runtime) => runtime.getBulkFailures(BulkOperationId("bulk")),
  proposeMigration: (runtime) =>
    runtime.proposeMigration!(DefinitionId("order:1"), DefinitionId("order:2")),
  checkMigration: (runtime) =>
    runtime.checkMigration!({
      sourceDefinitionId: DefinitionId("order:1"),
      targetDefinitionId: DefinitionId("order:2"),
      mappings: [],
    }),
}

describe("a failing runtime", () => {
  test.each(Object.entries(EVERY_METHOD))(
    "rejects %s with the given error",
    async (_name, call) => {
      const error = new RuntimeError("misconfigured", "The connection is not set up correctly.")

      await expect(call(new FailingRuntime(error))).rejects.toBe(error)
    },
  )
})
