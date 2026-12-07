/**
 * The cockpit's instance of a Camunda 8 cluster (#767, slice C5): the instance feed and
 * `engine_open_cockpit`'s instance over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case), held to the web app's instance screen of the same instance (D2): its
 * root incidents, one in a called instance shaped as Camunda 7's copy at the call activity, its
 * waits, its own variables, where it runs and where an incident lies. A cluster keeps no activity
 * instances and offers no remedy here (null); an ended instance reads as ended, one the cluster
 * does not know is refused (`UNKNOWN_INSTANCE`), a diagram it no longer answers is said, and a list
 * it cut is a lower bound.
 */

import { describe, expect, it } from "vitest"
import {
  ElementId,
  type InstanceDetail,
  InstanceId,
  IsoTimestamp,
  type ProcessRuntime,
  TaskId,
} from "@miragon/pulse-engine-core"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_INSTANCE_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { InstanceDetailData } from "../../view-models.js"

/** DSP-3001, which waits at its call activity for the root incident of the instance it called. */
const CALLER = "fake-DSP-3001"
const CALLED = "fake-label-of-DSP-3001"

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

/** The instance feed's answer and the web app's screen of `instance` on the cluster `runtime`. */
async function bothOf(instance: string, runtime: () => ProcessRuntime = () => worldRuntime()) {
  const server = clusterServer(runtime)
  const [data, screen] = await Promise.all([
    server.call(ENGINE_INSTANCE_DETAIL_DATA, { processInstanceId: instance }),
    server.call(ENGINE_SCREEN_INSTANCE_DATA, { instance }),
  ])
  return {
    data: data as unknown as InstanceDetailData,
    screen: screen as unknown as InstanceScreenData,
  }
}

describe("the instance of a Camunda 8 cluster", () => {
  it("is the web app's instance screen: its root incident in a called instance at the call activity", async () => {
    const { data, screen } = await bothOf(CALLER)
    const [card] = screen.incidents
    expect(data.incidentCount).toBe(screen.incidents.length)
    expect(data.incidents).toEqual([
      {
        id: card?.rootIncident.id,
        processInstanceId: CALLER,
        businessKey: "DSP-3001",
        incidentType: card?.type,
        incidentMessage: null,
        incidentTimestamp: card?.createdAt,
        activityId: "Activity_PrintShippingLabel",
        activityName: "Print shipping label",
        recovery: null,
        cockpitInstanceUrl: null,
        rootIncidentId: card?.rootIncident.id,
        rootCause: {
          incidentId: card?.rootIncident.id,
          message: card?.message,
          activityId: card?.elementId,
          activityName: null,
          processInstanceId: CALLED,
        },
      },
    ])
    expect(data).toMatchObject({
      instance: {
        id: CALLER,
        definitionId: screen.instance.definition.id,
        businessKey: "DSP-3001",
        suspended: false,
        ended: false,
      },
      processDefinitionName: "Dispatch order",
      definitionKey: "pulse-dispatch",
      definitionVersion: 1,
      activityTree: null,
      variables: { orderId: { value: "ORD-1001" } },
      callerInstanceId: null,
      startTime: screen.instance.startedAt,
      diagramDefinitionId: screen.instance.definition.id,
      activeActivityIds: ["Activity_PrintShippingLabel"],
      incidentActivityIds: ["Activity_PrintShippingLabel"],
      openTasks: [],
      openTaskCount: 0,
      engineId: "c8",
    })
    // Where it waits: in the instance it called, at that one's failing task.
    expect(data.waits).toEqual([
      {
        elementId: "Activity_RenderLabel",
        elementName: null,
        kind: "asyncContinuation",
        since: null,
        dueAt: null,
        assignee: null,
        detail: null,
        retriesLeft: 0,
        calledInstanceId: CALLED,
      },
    ])
    for (const flag of ["incidentCountAtLeast", "openTaskCountAtLeast", "variablesCut"]) {
      expect(data).not.toHaveProperty(flag)
    }
    expect(data).not.toHaveProperty("diagramUnread")
  })

  it("names an incident of its own at its element by its diagram, with its message, and its caller", async () => {
    const { data, screen } = await bothOf(CALLED)
    expect(data.incidents).toEqual([
      expect.objectContaining({
        id: screen.incidents[0]?.rootIncident.id,
        processInstanceId: CALLED,
        incidentMessage: "Cannot resolve identifier",
        activityId: "Activity_RenderLabel",
        activityName: "Render label",
        recovery: null,
      }),
    ])
    expect(data.incidents[0]).not.toHaveProperty("rootCause")
    expect(data).toMatchObject({
      callerInstanceId: CALLER,
      incidentActivityIds: ["Activity_RenderLabel"],
      waits: [expect.objectContaining({ elementName: "Render label", calledInstanceId: null })],
    })
  })

  it("reads an ended instance as ended, and says so to the model", async () => {
    const server = clusterServer(() => worldRuntime())
    const data = await server.call(ENGINE_INSTANCE_DETAIL_DATA, {
      processInstanceId: "fake-ORD-1003",
    })
    expect(data).toMatchObject({
      instance: { id: "fake-ORD-1003", ended: true, suspended: false },
      incidents: [],
      waits: [],
      activeActivityIds: [],
    })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "instance-detail",
      processInstanceId: "fake-ORD-1003",
    })
    expect(facts).toMatchObject({ state: "ended", rootIncidentCount: 0, openTaskCount: 0 })
  })

  it("takes its own user tasks as open tasks by the key, creation and priority it names, no form", async () => {
    const userTask = {
      instanceId: InstanceId(CALLED),
      elementId: ElementId("Activity_Approve"),
      kind: "userTask" as const,
      assignee: "demo",
      dueAt: IsoTimestamp("2026-12-02T10:00:00.000Z"),
    }
    const named = {
      ...userTask,
      elementId: ElementId("Activity_Check"),
      since: IsoTimestamp("2026-12-01T09:00:00.000Z"),
      taskId: TaskId("2251799813685310"),
      createdAt: IsoTimestamp("2026-12-01T09:00:00.250Z"),
      priority: 75,
    }
    const runtime = detailsPatched((detail) => ({
      ...detail,
      waitStates: [...detail.waitStates, userTask, named],
    }))
    const { data } = await bothOf(CALLED, () => runtime)
    const task = {
      name: null,
      assignee: "demo",
      due: "2026-12-02T10:00:00.000Z",
      processDefinitionId: data.instance.definitionId,
      processInstanceId: CALLED,
      description: null,
      formSchema: null,
    }
    expect(data.openTasks).toEqual([
      { ...task, id: null, created: null, priority: null, taskDefinitionKey: "Activity_Approve" },
      {
        ...task,
        id: "2251799813685310",
        created: "2026-12-01T09:00:00.250Z",
        priority: 75,
        taskDefinitionKey: "Activity_Check",
      },
    ])
    expect(data.openTaskCount).toBe(2)
    // Its wait since its task's creation, by its key and its priority.
    expect(data.waits?.at(-1)).toMatchObject({
      since: "2026-12-01T09:00:00.250Z",
      taskId: "2251799813685310",
      priority: 75,
    })
  })

  it("says a list the cluster cut as a lower bound, and a value it cut off", async () => {
    const runtime = detailsPatched((detail) => ({
      ...detail,
      variables: detail.variables.map((variable) => ({
        ...variable,
        valueJson: '"ORD-10',
        truncated: true,
      })),
      truncated: { path: true, incidents: true, waitStates: true, variables: true },
    }))
    const server = clusterServer(() => runtime)
    const data = await server.call(ENGINE_INSTANCE_DETAIL_DATA, { processInstanceId: CALLER })
    expect(data).toMatchObject({
      incidentCountAtLeast: true,
      openTaskCountAtLeast: true,
      variablesCut: true,
      // A cut value is no JSON: its start, as it is.
      variables: { orderId: { value: '"ORD-10', truncated: true } },
    })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "instance-detail",
      processInstanceId: CALLER,
    })
    expect(facts).toMatchObject({ rootIncidentCountAtLeast: true, openTaskCountAtLeast: true })
  })

  it("says a version's diagram the cluster no longer answers, and names nothing from it", async () => {
    const runtime = worldRuntime({ getDiagramXml: () => Promise.resolve(undefined) })
    const server = clusterServer(() => runtime)
    const data = await server.call(ENGINE_INSTANCE_DETAIL_DATA, { processInstanceId: CALLED })
    expect(data).toMatchObject({
      diagramDefinitionId: null,
      diagramUnread: true,
      incidents: [
        expect.objectContaining({ activityId: "Activity_RenderLabel", activityName: null }),
      ],
    })
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "instance-detail",
      processInstanceId: CALLED,
    })
    expect(facts).toMatchObject({ diagramUnread: true })
  })

  it("refuses an instance the cluster does not know, running or ended, by the screen's code", async () => {
    const server = clusterServer(() => worldRuntime())
    await expect(
      server.call(ENGINE_INSTANCE_DETAIL_DATA, { processInstanceId: "2251799813689999" }),
      // The tool's error, its text JSON-quoted in the helper's failure.
    ).rejects.toThrow(/\[UNKNOWN_INSTANCE\] Instance \\"2251799813689999\\" is not on engine/)
  })
})
