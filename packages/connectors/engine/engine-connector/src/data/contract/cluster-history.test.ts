/**
 * The cockpit's history of a Camunda 8 cluster's instance (#767, slice C5): the history feed and
 * `engine_open_cockpit`'s history over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case), held to the path of the web app's instance screen (D2): its steps in
 * start order, the newest at most a page, counted whole or as a lower bound where the cluster cut
 * the path, the instance's state in the cluster's word, no activity instance or engine type (null).
 */

import { describe, expect, it } from "vitest"
import {
  ElementId,
  type ElementRun,
  type InstanceDetail,
  IsoTimestamp,
} from "@miragon/pulse-engine-core"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_INSTANCE_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import { HISTORY_PAGE_SIZE, type HistoryTimelineData } from "../../view-models.js"

const CALLER = "fake-DSP-3001"

/** The kit's world whose instance details `patch` rewrites. */
const detailsPatched = (patch: (detail: InstanceDetail) => InstanceDetail) => {
  const world = worldRuntime()
  return worldRuntime({
    getInstanceDetail: async (id) => {
      const detail = await world.getInstanceDetail(id)
      return detail === undefined ? undefined : patch(detail)
    },
  })
}

/** `count` completed steps, a second apart, `Step_<n>` each. */
function steps(count: number): ElementRun[] {
  return Array.from({ length: count }, (_, index) => ({
    elementId: ElementId(`Step_${String(index)}`),
    startedAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8) + index * 1000).toISOString()),
    endedAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8) + index * 1000 + 500).toISOString()),
    canceled: false,
  }))
}

const historyOf = (data: Record<string, unknown>) => data as unknown as HistoryTimelineData

describe("the history of a Camunda 8 cluster's instance", () => {
  it("is the web app's instance screen's path, its state the cluster's word", async () => {
    const server = clusterServer(() => worldRuntime())
    const [history, screen] = await Promise.all([
      server.call(ENGINE_HISTORY_TIMELINE_DATA, { processInstanceId: CALLER }),
      server.call(ENGINE_SCREEN_INSTANCE_DATA, { instance: CALLER }),
    ])
    const { path, instance } = screen as unknown as InstanceScreenData
    expect(historyOf(history)).toMatchObject({
      processInstance: {
        id: CALLER,
        businessKey: "DSP-3001",
        processDefinitionKey: "pulse-dispatch",
        processDefinitionName: "Dispatch order",
        startTime: instance.startedAt,
        endTime: null,
        durationInMillis: null,
        state: "ACTIVE",
      },
      totalActivities: path.length,
      newestSteps: true,
      incidentActivityIds: ["Activity_PrintShippingLabel"],
      engineId: "c8",
    })
    expect(historyOf(history).activities).toEqual(
      path.map((row) => ({
        id: null,
        activityId: row.elementId,
        activityName: expect.any(String) as unknown,
        activityType: null,
        startTime: row.startedAt,
        endTime: row.endedAt ?? null,
        durationInMillis: row.durationMs ?? null,
        assignee: null,
        taskId: null,
        canceled: false,
      })),
    )
    expect(history).not.toHaveProperty("totalActivitiesAtLeast")
  })

  it("shows the newest page of a longer path in start order, and counts the whole", async () => {
    const runtime = detailsPatched((detail) => ({ ...detail, path: steps(150) }))
    const server = clusterServer(() => runtime)
    const history = historyOf(
      await server.call(ENGINE_HISTORY_TIMELINE_DATA, { processInstanceId: CALLER }),
    )
    expect(history.totalActivities).toBe(150)
    expect(history.activities).toHaveLength(HISTORY_PAGE_SIZE)
    expect(history.activities[0]?.activityId).toBe("Step_50")
    expect(history.activities.at(-1)?.activityId).toBe("Step_149")
    expect(history.activities[0]?.durationInMillis).toBe(500)
  })

  it("counts a path the cluster cut as a lower bound, and says so to the model", async () => {
    const runtime = detailsPatched((detail) => ({
      ...detail,
      path: steps(120),
      truncated: { ...detail.truncated, path: true },
    }))
    const server = clusterServer(() => runtime)
    const history = await server.call(ENGINE_HISTORY_TIMELINE_DATA, { processInstanceId: CALLER })
    expect(history).toMatchObject({ totalActivities: 120, totalActivitiesAtLeast: true })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "history",
      processInstanceId: CALLER,
    })
    expect(facts).toMatchObject({
      found: true,
      state: "ACTIVE",
      totalActivities: 120,
      totalActivitiesAtLeast: true,
    })
  })

  it("names an ended instance's end, its duration and its state, completed or cancelled", async () => {
    const ended = await clusterServer(() => worldRuntime()).call(ENGINE_HISTORY_TIMELINE_DATA, {
      processInstanceId: "fake-ORD-1003",
    })
    const { processInstance } = historyOf(ended)
    expect(processInstance?.state).toBe("COMPLETED")
    expect(processInstance?.endTime).not.toBeNull()
    expect(processInstance?.durationInMillis).toBe(
      Date.parse(processInstance?.endTime ?? "") - Date.parse(processInstance?.startTime ?? ""),
    )
    const runtime = detailsPatched((detail) => ({
      ...detail,
      instance: { ...detail.instance, state: "terminated" },
    }))
    const terminated = await clusterServer(() => runtime).call(ENGINE_HISTORY_TIMELINE_DATA, {
      processInstanceId: "fake-ORD-1003",
    })
    expect(historyOf(terminated).processInstance?.state).toBe("TERMINATED")
  })
})
