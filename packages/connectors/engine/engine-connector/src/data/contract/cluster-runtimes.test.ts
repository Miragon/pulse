/**
 * The runtimes a Camunda 8 cluster's routes and feeds read through (#767, the follow-up of #823):
 * ONE per call. A route that reads several parts, each on a floor of its own (the engine screen's
 * processes, the scan of the newest incidents, what the cluster says it is, the list of a process,
 * the counts it builds), reads them through the call's runtime where a floor holds no answer, so
 * the cluster's version (GET /v2/topology) and the versions its incidents name are read once a
 * call. Each part built a runtime of its own before, two or three a call, each reading the
 * cluster's version again; a cluster's incident, which the cockpit opens at its instance, read the
 * incident through one and the instance through another. The cockpit's process
 * (cluster-process.runtime.test.ts) is held apart.
 */

import { describe, expect, it, vi } from "vitest"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
  ENGINE_PROCESS_STATS,
  ENGINE_SCREEN_INCIDENTS_DATA,
  ENGINE_SCREEN_JOBS_DATA,
  ENGINE_SCREEN_TASKS_DATA,
  ENGINE_SCREEN_CAUSES_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

const ORDER = "pulse-order"

describe("the runtime a Camunda 8 cluster's routes and feeds read through", () => {
  it.each([
    ["the cockpit's overview", ENGINE_COCKPIT_OVERVIEW_DATA, {}],
    ["the cockpit's health", ENGINE_HEALTH_DATA, {}],
    // Its start reads the health and the processes beside each other, through one (#941).
    ["engine_open_cockpit's overview", ENGINE_OPEN_COCKPIT, { view: "overview" }],
    ["the cockpit's incidents", ENGINE_INCIDENTS_DATA, {}],
    ["the cockpit's incidents of a key", ENGINE_INCIDENTS_DATA, { processDefinitionKey: ORDER }],
    [
      "the cockpit's instance list of a key",
      ENGINE_PROCESS_INSTANCES_DATA,
      { processDefinitionKey: ORDER },
    ],
    ["the web app's engine screen", ENGINE_SCREEN_PROCESSES_DATA, {}],
    ["the web app's incident list", ENGINE_SCREEN_INCIDENTS_DATA, {}],
    ["the job list feed", ENGINE_SCREEN_JOBS_DATA, { failedOnly: true }],
    [
      "the model's job list of a key",
      ENGINE_GET_SCREEN,
      { screen: "jobs", processDefinitionKey: ORDER, failedOnly: true },
    ],
    ["the task list feed", ENGINE_SCREEN_TASKS_DATA, {}],
    ["the cause list feed", ENGINE_SCREEN_CAUSES_DATA, {}],
    [
      "the model's cause of a key",
      ENGINE_GET_SCREEN,
      {
        screen: "causes",
        processDefinitionKey: ORDER,
        activityId: "Activity_ChargePayment",
        incidentType: "JOB_NO_RETRIES",
        messageSignature: "cannot resolve identifier",
      },
    ],
    [
      "the model's task list of a key",
      ENGINE_GET_SCREEN,
      { screen: "tasks", processDefinitionKey: ORDER },
    ],
    ["the web app's verdict", ENGINE_SCREEN_VERDICT_DATA, {}],
    ["engine_status", ENGINE_STATUS, {}],
    [
      "engine_status of two keys",
      ENGINE_STATUS,
      { processDefinitionKeyIn: [ORDER, "pulse-label"] },
    ],
    ["engine_activity_counts", ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: ORDER }],
    ["engine_process_stats", ENGINE_PROCESS_STATS, { processDefinitionKey: ORDER, bucket: "day" }],
  ])("is one per call: %s", async (_, tool, args) => {
    const built = vi.fn(() => worldRuntime())
    const answer = await clusterServer(built).result(tool, args)
    expect(answer.isError, JSON.stringify(answer)).not.toBe(true)
    expect(built).toHaveBeenCalledTimes(1)
  })

  // The incident's read opens the instance route, which reads through the runtime it read through.
  it("is one per call: engine_open_cockpit's incident, opened at its instance", async () => {
    const [incident] = (await worldRuntime().searchIncidents({}, { limit: 1 })).items
    const built = vi.fn(() => worldRuntime())
    const answer = await clusterServer(built).result(ENGINE_OPEN_COCKPIT, {
      view: "incident-detail",
      incidentId: incident.id,
    })
    expect(answer.isError, JSON.stringify(answer)).not.toBe(true)
    expect(answer.structuredContent).toMatchObject({
      start: { view: { section: "instance-detail" } },
    })
    expect(built).toHaveBeenCalledTimes(1)
  })
})
