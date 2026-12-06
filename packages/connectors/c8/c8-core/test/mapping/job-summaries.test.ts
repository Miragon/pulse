import { BpmnProcessId, DefinitionId, type DefinitionRef } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { JobSummaries } from "../../src/mapping/job-summaries.js"
import { JsonObject } from "../../src/rest/json-object.js"
import { CamundaViews } from "../../src/rest/camunda-views.js"
import { jobRow } from "../support/job-cluster.js"
import { STARTED_AT } from "../support/rows.js"

const ORDER: DefinitionRef = {
  id: DefinitionId("100"),
  bpmnProcessId: BpmnProcessId("order"),
  tenantId: null,
  version: 2,
}

const viewOf = (extra: object = {}) => CamundaViews.jobRow(JsonObject.of(jobRow("7", extra), "job"))

describe("a job of the cluster's search as the contract's job", () => {
  test("names its key, instance, version, element, retries left, message and creation", () => {
    const view = viewOf({ state: "FAILED", retries: 0, errorMessage: "Card expired" })

    expect(JobSummaries.of(view, ORDER)).toStrictEqual({
      id: "7",
      instanceId: "200",
      definition: ORDER,
      retriesLeft: 0,
      elementId: "Charge",
      message: "Card expired",
      createdAt: STARTED_AT,
    })
  })

  test("keeps the retries a job has left", () => {
    expect(JobSummaries.of(viewOf({ retries: 3 }), ORDER).retriesLeft).toBe(3)
  })

  test("reads negative retries, as a worker may fail a job with, as none left", () => {
    expect(JobSummaries.of(viewOf({ retries: -1 }), ORDER).retriesLeft).toBe(0)
  })

  test("names no element, message or creation where the row holds none", () => {
    const view = viewOf({ elementId: null, errorMessage: "", creationTime: null })

    expect(JobSummaries.of(view, ORDER)).toStrictEqual({
      id: "7",
      instanceId: "200",
      definition: ORDER,
      retriesLeft: 3,
    })
  })

  test("asks for a row's version by its key and process", () => {
    expect(JobSummaries.versionOf(viewOf())).toStrictEqual({ key: "100", bpmnProcessId: "order" })
  })

  test.each([
    ["no version", { processDefinitionKey: null }],
    ["no process", { processDefinitionId: null }],
    ["neither", { processDefinitionKey: null, processDefinitionId: null }],
  ])(
    "asks for no version where a row names %s, as an import of Operate 8.7 may",
    (_name, extra) => {
      expect(JobSummaries.versionOf(viewOf(extra))).toBeUndefined()
    },
  )
})
