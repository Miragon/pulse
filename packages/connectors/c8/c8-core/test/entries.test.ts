import { describe, expect, it } from "vitest"
import * as core from "../src/index.js"
import * as testing from "../src/testing/index.js"

describe("the @miragon/pulse-c8-core entry", () => {
  it("exports exactly the runtime, the rule of its failures, the commands, a write with the rule of its failures, the rules of its keys, cursors and incident types, a cluster's status, the selection of an instance, its watch, its inspection with its state and values, its reads over one runtime, its scan, its jobs without retries and a process's open user tasks, and the REST client it is built on", () => {
    expect(Object.keys(core).sort()).toStrictEqual([
      "C8Commands",
      "C8Failures",
      "C8Runtime",
      "C8WriteError",
      "C8WriteFailures",
      "C8Writes",
      "ClusterInspection",
      "ClusterJudgements",
      "ClusterStatus",
      "ClusterValues",
      "FailedJobs",
      "IncidentScans",
      "IncidentTypes",
      "InstanceSelection",
      "InstanceWatch",
      "Keys",
      "PageCursors",
      "ProcessTasks",
      "RestCamundaClient",
      "StateWords",
      "StatusReads",
      "UnexpectedAnswerError",
    ])
  })
})

describe("the @miragon/pulse-c8-core/testing entry", () => {
  it("exports exactly the recorded board, screen and status engines and the seeds of the conformance world, its tenants, its jobs, its retried incidents and its changed variables", () => {
    expect(Object.keys(testing).sort()).toStrictEqual([
      "C8CancelSeed",
      "C8JobSeed",
      "C8RetrySeed",
      "C8TenantSeed",
      "C8VariableSeed",
      "C8WorldSeed",
      "C8_BOARD_ENGINE",
      "C8_SCREEN_ENGINE",
      "C8_STATUS_ENGINE",
    ])
  })
})
