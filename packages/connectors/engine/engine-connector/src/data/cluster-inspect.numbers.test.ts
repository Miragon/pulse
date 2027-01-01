/**
 * The same instance on every surface (D2, #841 M1): `engine_inspect_process_instance` on c8-core's
 * recorded screen engine (`C8_SCREEN_ENGINE`, recorded from the kit's world on a cluster) served on
 * loopback and read over the server's own Camunda 8 wire, held to the instance screen the model and
 * the web app read of the same instance (c8-inspect.test-support.ts): DSP-3001, which waits at its
 * call activity for the root incident of the instance it called, and that instance, with its caller.
 * The inspection sends nothing the recording lacks, the screen's reads alone: a cluster's incident
 * rows carry their whole message, so it reads no incident again. A cut list needs more than a
 * recording holds: lib/engine/cluster-inspection.test.ts holds those over the kit's world.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import { clusterReadOf } from "../lib/core-adapter/c8-activity-counts.test-support.js"
import { inspectOfCluster } from "../lib/core-adapter/c8-inspect.test-support.js"
import { ENGINE_INSPECT_PROCESS_INSTANCE } from "../tool-names.js"
import {
  bootRecorded,
  RECORDED_C8,
  recordedEngines,
} from "../tools/test-support/recorded-screens.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_SCREEN_ENGINE.asOf) })
})

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

/** The instance screens the recording expects: DSP-3001, and the instance it called. */
const EXPECTED = C8_SCREEN_ENGINE.expected as Record<
  "instance" | "calledInstance",
  InstanceScreenData
>
const CALLER = EXPECTED.instance.instance.id
const CALLED = EXPECTED.calledInstance.instance.id

/** The inspection and the screen of `instanceId` on the recorded cluster, held to each other. */
async function inspected(instanceId: string) {
  const { engine, call } = await bootRecorded(RECORDED_C8)
  const read = clusterReadOf(call, C8_SCREEN_ENGINE.engine)
  const both = await inspectOfCluster(read, instanceId)
  expect(engine.unanswered).toEqual([])
  const sent = engine.seen.map(({ method, target }) => `${method} ${target}`)
  return { ...both, sent }
}

describe("engine_inspect_process_instance on the recorded cluster: the instance screen's numbers", () => {
  it.each([
    ["DSP-3001", CALLER],
    ["the instance DSP-3001 called", CALLED],
  ])("%s", async (_name, instanceId) => {
    const { view, sent } = await inspected(instanceId)
    expect(view).toMatchObject({ id: instanceId, state: "ACTIVE" })
    expect(sent.filter((request) => request.startsWith("GET /v2/incidents/"))).toEqual([])
  })

  it("DSP-3001 waits at its call for the incident of the instance it called, its one child", async () => {
    const { view, screen } = await inspected(CALLER)
    const [card] = screen.incidents
    expect(view).toMatchObject({
      businessKey: "DSP-3001",
      incidents: [
        {
          id: card?.rootIncident.id,
          activityId: card?.elementId,
          processInstanceId: CALLED,
          since: card?.createdAt,
        },
      ],
      children: [{ id: CALLED, parentId: CALLER, state: "ACTIVE" }],
      unread: [
        "waitingAt.activityType",
        "waitingAt.workerId",
        "waitingAt.lockExpirationTime",
        "waitingAt.errorMessage",
        "children.version",
        "children.businessKey",
        "timeline.activityType",
        "timeline.assignee",
        "timeline.calledProcessInstanceId",
        "timeline.incidents",
      ],
    })
    expect(view).not.toHaveProperty("truncated")
  })

  it("the instance it called names its caller, its root unread, and no instance of its own", async () => {
    const { view } = await inspected(CALLED)
    expect(view).toMatchObject({ parentId: CALLER, rootId: null, children: [] })
    expect(view.unread).toContain("rootId")
    expect(view.incidents).toEqual([expect.not.objectContaining({ processInstanceId: CALLED })])
  })

  it("reads nothing where its id is no cluster's key", async () => {
    const { engine, call } = await bootRecorded(RECORDED_C8)
    const result = await call(ENGINE_INSPECT_PROCESS_INSTANCE, {
      processInstanceId: "f81d4fae-7dec",
    })
    expect(result.isError).toBe(true)
    expect(engine.seen).toEqual([])
  })
})
