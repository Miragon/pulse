import { describe, expect, it } from "vitest"
import * as core from "../src/index.js"
import * as testing from "../src/testing/index.js"

describe("the @miragon/pulse-engine-core entries", () => {
  it("export exactly the ids, the failure kinds and the rules of the contract", () => {
    expect(Object.keys(core).sort()).toEqual([
      "BpmnProcessId",
      "BulkOperationId",
      "DefinitionId",
      "ElementId",
      "FailingRuntime",
      "IncidentCauses",
      "IncidentId",
      "InstanceId",
      "IsoTimestamp",
      "JobId",
      "MoveReasons",
      "PageCursor",
      "ProcessTenants",
      "RootCauses",
      "RuntimeError",
      "TaskId",
      "TenantId",
      "ValueKinds",
      "Verdicts",
    ])
  })

  it("export exactly the conformance kit, the fake engine and its world from ./testing", () => {
    expect(Object.keys(testing).sort()).toEqual([
      "BULK_CANCELLATION_CASE",
      "CASE",
      "COMMAND_CASE",
      "ConformanceKit",
      "FakeEngine",
      "FakeWorld",
      "INCIDENT_RETRY_CASE",
      "INSTANCE_CANCELLATION_CASE",
      "INSTANCE_MIGRATION_CASE",
      "JOB_CASE",
      "MIGRATION_STOP_CASE",
      "NEUTRAL_DIAGRAMS",
      "PatchedCommands",
      "PatchedRuntime",
      "TENANT_CASE",
      "TOKEN_MOVE_CASE",
      "VARIABLE_CHANGE_CASE",
      "WORLD_BULK_INSTANCES",
      "WORLD_CANCEL_INSTANCES",
      "WORLD_COMMAND_INSTANCES",
      "WORLD_DEPLOYMENTS",
      "WORLD_ELEMENT",
      "WORLD_INSTANCES",
      "WORLD_JOB",
      "WORLD_JOB_INSTANCES",
      "WORLD_LOCAL_VARIABLE",
      "WORLD_MIGRATION_INSTANCES",
      "WORLD_PROCESS",
      "WORLD_RETRY_INSTANCES",
      "WORLD_SECOND_TOKEN",
      "WORLD_TASK_ASSIGNEE",
      "WORLD_TENANT",
      "WORLD_TENANT_CLAIM",
      "WORLD_TENANT_DEPLOYMENTS",
      "WORLD_TENANT_INSTANCES",
      "WORLD_TENANT_WAITING",
      "WORLD_VARIABLE_INSTANCES",
    ])
  })
})
