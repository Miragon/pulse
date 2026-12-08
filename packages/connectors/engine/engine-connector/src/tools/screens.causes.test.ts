/**
 * An engine's open root incidents by process and cause as the model's screen (#671, slice S5):
 * `engine_get_screen` with `screen` `causes` groups the newest open root incidents the filter finds
 * by process and cause, over the engine screen's processes, as its feed sends them; a cluster's
 * walk is 1,000 deep in pages of 100, a Camunda 7 engine's 2,000 in pages of 500 (I1 (b)), each on
 * its floor, and the answer is built per call. Over the kit's fake engine with its read world (two
 * root incidents of two failures, pulse-order's charge and pulse-label's rendering) handed in as the
 * engine contract's runtime, and a patched search where a test needs more incidents than a walk
 * reads. The recorded wires of both dialects are the numbers tests'.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { IncidentCauses, RuntimeError } from "@miragon/pulse-engine-core"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { ENGINE_SCREEN_CAUSES_DATA } from "../tool-names.js"
import { clusterIncident, searchOf } from "../data/cluster-incidents.test-support.js"
import { causeServer } from "./test-support/cause-server.js"
import { feedPayload } from "./test-support/feed-payload.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:30Z") })
})

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const CHARGE = "Activity_ChargePayment"
const RENDER = "Activity_RenderLabel"
const SIGNATURE = IncidentCauses.signature("Cannot resolve identifier")

/** The cause of each group: its process, element and type. */
const causesOf = (groups: readonly { bpmnProcessId: string; elementId: string; type: string }[]) =>
  groups.map(({ bpmnProcessId, elementId, type }) => `${bpmnProcessId}/${elementId}/${type}`)

describe("engine_get_screen's cause list of the whole engine", () => {
  it("groups a cluster's newest open root incidents by process and cause, from its 1,000 in pages of 100", async () => {
    const { asked, causes } = causeServer(runtime)

    const data = await causes()

    expect(asked.searches).toStrictEqual([[{}, { limit: 100 }]])
    expect(data.read).toStrictEqual({
      limit: 1_000,
      incidents: 2,
      complete: true,
      olderBefore: null,
    })
    expect(causesOf(data.groups ?? [])).toEqual(
      expect.arrayContaining([
        `pulse-order/${CHARGE}/failedTask`,
        `pulse-label/${RENDER}/failedTask`,
      ]),
    )
    expect(data.groups?.map(({ count, countAtLeast }) => [count, countAtLeast])).toEqual([
      [1, undefined],
      [1, undefined],
    ])
    expect(data.totals).toMatchObject({ processes: 2, incidents: 2 })
    expect(data.unread).toBeUndefined()
    expect(data.cause).toBeUndefined()
  })

  it("reads a Camunda 7 engine's 2,000 in pages of 500, and names its incidents outside any process", async () => {
    const { asked, causes } = causeServer(runtime, "c7")

    const data = await causes()
    const ofProcess = await causes({ processDefinitionKey: "pulse-order" })

    expect(asked.searches).toStrictEqual([
      [{}, { limit: 500 }],
      [{ bpmnProcessId: "pulse-order" }, { limit: 500 }],
    ])
    expect(data.read.limit).toBe(2_000)
    expect(data.unread).toStrictEqual(["outsideAnyProcess"])
    expect(ofProcess.unread).toBeUndefined()
    expect(causesOf(ofProcess.groups ?? [])).toEqual([`pulse-order/${CHARGE}/failedTask`])
  })

  it("builds each answer anew over its reads' floors, the model's and the feed's alike", async () => {
    const { asked, call, causes } = causeServer(runtime)

    const first = await causes()
    const feed = feedPayload(await call(ENGINE_SCREEN_CAUSES_DATA, {}))
    const again = await causes()

    expect(asked.searches).toHaveLength(1)
    expect(asked.definitions).toBe(1)
    expect(feed).toEqual(first)
    expect(again).toEqual(first)
  })

  it("searches the causes by the feed's q alone, never a count", async () => {
    const { asked, call, causes } = causeServer(runtime)

    const whole = await causes()
    const found = feedPayload<typeof whole>(await call(ENGINE_SCREEN_CAUSES_DATA, { q: "label" }))

    expect(asked.searches).toHaveLength(1)
    expect(causesOf(found.groups ?? [])).toEqual([`pulse-label/${RENDER}/failedTask`])
    expect(found.totals).toEqual(whole.totals)
  })

  it("says a walk that stopped: each group a lower bound, its head raised to what it read", async () => {
    const { causes } = causeServer(runtime, "cluster", {
      searchIncidents: (_, page) => searchOf(1_500)(page),
    })

    const data = await causes()

    expect(data.read).toMatchObject({ limit: 1_000, incidents: 1_000, complete: false })
    expect(data.read.olderBefore).toBe(
      new Date(Date.parse(clusterIncident(999).createdAt) + 1).toISOString(),
    )
    expect(data.groups).toHaveLength(1)
    expect(data.groups?.[0]).toMatchObject({ count: 1_000, countAtLeast: true })
    expect(data.processes?.[0]).toMatchObject({
      bpmnProcessId: "pulse-order",
      incidents: 1_000,
      incidentsAtLeast: true,
    })
    expect(data.totals).toMatchObject({ incidentsAtLeast: true })
  })

  it("fails as its walk or its processes fail, never a list of zeros", async () => {
    const down = new RuntimeError("unreachable", "The search failed.")
    const { call } = causeServer(runtime, "cluster", {
      searchIncidents: () => Promise.reject(down),
    })

    const result = await call("engine_get_screen", { screen: "causes" })

    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toMatch(/^\[unreachable\] .*The search failed\./)
  })
})

describe("engine_get_screen's cause list narrowed", () => {
  it("pushes a process in its tenant, an element, a type and a time down, never a signature", async () => {
    const { asked, causes } = causeServer(runtime, "c7")

    const data = await causes({
      processDefinitionKey: "pulse-order",
      tenantId: "north",
      activityId: CHARGE,
      incidentType: "failedTask",
      incidentTimestampBefore: "2026-11-30T12:00:00Z",
    })

    expect(asked.searches).toStrictEqual([
      [
        {
          bpmnProcessId: "pulse-order",
          tenantId: "north",
          elementId: CHARGE,
          type: "failedTask",
          createdBefore: "2026-11-30T12:00:00.000Z",
        },
        { limit: 500 },
      ],
    ])
    expect(data.filter).toStrictEqual({
      bpmnProcessId: "pulse-order",
      tenantId: "north",
      elementId: CHARGE,
      type: "failedTask",
      before: "2026-11-30T12:00:00.000Z",
    })
    expect(data.unread).toBeUndefined()
  })

  it("reads a Camunda 7 multi-instance body's id as its element", async () => {
    const { asked, causes } = causeServer(runtime, "c7")

    const data = await causes({ activityId: `${CHARGE}#multiInstanceBody` })

    expect(asked.searches.map(([filter]) => filter)).toStrictEqual([{ elementId: CHARGE }])
    expect(data.filter.elementId).toBe(CHARGE)
    expect(causesOf(data.groups ?? [])).toEqual([`pulse-order/${CHARGE}/failedTask`])
  })

  it("keeps a cluster's element as it is named", async () => {
    const { asked, causes } = causeServer(runtime)

    await causes({ activityId: `${CHARGE}#multiInstanceBody` })

    expect(asked.searches.map(([filter]) => filter)).toStrictEqual([
      { elementId: `${CHARGE}#multiInstanceBody` },
    ])
  })
})

describe("engine_get_screen's cause and its incidents", () => {
  const CAUSE = { activityId: CHARGE, incidentType: "failedTask", messageSignature: SIGNATURE }

  it("counts its element and type from a walk that read them all, without a count", async () => {
    const { asked, causes } = causeServer(runtime, "c7")

    const data = await causes(CAUSE)

    expect(asked.counts).toStrictEqual([])
    expect(data.cause?.atElement).toStrictEqual({ count: 1 })
    expect(data.cause?.rows.map(({ elementId }) => elementId)).toEqual([CHARGE])
    expect(data.cause?.next).toBeNull()
  })

  it("counts its element and type by the engine where the walk stopped, null where that failed", async () => {
    const search = searchOf(1_200)
    const counted = causeServer(runtime, "cluster", {
      searchIncidents: (_, page) => search(page),
      countIncidents: () => Promise.resolve({ count: 10_000, atLeast: true }),
    })
    const cause = { ...CAUSE, activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }
    const signature = IncidentCauses.signature(clusterIncident(0).message)

    const data = await counted.causes({ ...cause, messageSignature: signature })
    const failing = causeServer(runtime, "cluster", {
      searchIncidents: (_, page) => search(page),
      countIncidents: () => Promise.reject(new RuntimeError("unreachable", "No count.")),
    })
    const failed = await failing.causes({ ...cause, messageSignature: signature })

    expect(counted.asked.counts).toStrictEqual([
      { elementId: "chargePayment", type: "JOB_NO_RETRIES" },
    ])
    expect(data.cause?.atElement).toStrictEqual({ count: 10_000, atLeast: true })
    expect(data.cause?.rows).toHaveLength(50)
    expect(failed.cause?.atElement).toBeNull()
  })

  it("reads a later page of a Camunda 7 cause from the walk its first page keeps", async () => {
    const { asked, causes } = causeServer(runtime, "c7", {
      searchIncidents: (_, page) => searchOf(120)(page),
    })
    const cause = { activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }
    const named = {
      ...cause,
      messageSignature: IncidentCauses.signature(clusterIncident(0).message),
    }

    const first = await causes(named)
    const later = await causes({ ...named, after: first.cause?.next })

    expect(asked.searches).toHaveLength(1)
    expect(later.processes).toBeNull()
    expect(later.cause?.rows.map(({ id }) => id)).toEqual(
      Array.from({ length: 50 }, (_, n) => clusterIncident(50 + n).id),
    )
    expect(later.cause?.atElement).toBeUndefined()
  })

  it("reads a cluster's later page raised before its cursor, a scan of its own", async () => {
    const { asked, causes } = causeServer(runtime, "cluster", {
      searchIncidents: (_, page) => searchOf(120)(page),
    })
    const named = {
      activityId: "chargePayment",
      incidentType: "JOB_NO_RETRIES",
      messageSignature: IncidentCauses.signature(clusterIncident(0).message),
    }

    const first = await causes(named)
    await causes({ ...named, after: first.cause?.next })

    const before = new Date(Date.parse(clusterIncident(49).createdAt) + 1).toISOString()
    expect(asked.searches.map(([filter]) => filter.createdBefore)).toEqual([
      undefined,
      undefined,
      before,
      before,
    ])
  })
})
