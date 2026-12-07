/**
 * `engine_activity_counts` on a Camunda 8 cluster (#767, slice B2), over the kit's fake engine on a
 * camunda8 profile, the runtime handed in as the engine contract's: every version of a key that
 * runs something summed per element, in each tenant the engine's processes name it in or the one
 * `tenantId` names, the latest incident raised at each element from the newest 200 of the key, its
 * jobs without retries (#841 J6, activity-counts.cluster-jobs.test.ts) and open user tasks (U3,
 * activity-counts.cluster-tasks.test.ts), and null for what the contract does not hold (a called
 * instance's latest incident); a container the
 * cluster left undivided by engine-core's rule (its incidents
 * together, their split null, its running a lower bound); an unknown key, tenant or number refused;
 * a failed read worded by the contract's failure. The floors are activity-counts.floors.test.ts's,
 * the tenants' activity-counts.tenants.test.ts's, the recorded cluster's numbers against the web
 * app's process screen activity-counts.numbers.test.ts's, the real cluster's
 * c8-runtime.engine.test.ts's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  type DefinitionId,
  ElementId,
  type ElementStatistics,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { FakeWorld } from "@miragon/pulse-engine-core/testing"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { clusterServer, textOf } from "./test-support/cluster-counts.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

const { world } = FakeWorld.seed()
const ORDER_1 = world.definitionIds["order@1"]
const ORDER_2 = world.definitionIds["order@2"]

const server = (patch?: (engine: ProcessRuntime) => Partial<ProcessRuntime>) =>
  clusterServer(runtime, { patch })

/**
 * A row as the cluster gives it: what the contract does not hold, null; no open user task, no job
 * without retries.
 */
const row = (activityId: string, counts: Record<string, unknown>) => ({
  activityId,
  name: expect.any(String) as unknown,
  inDiagram: true,
  running: 0,
  openTasks: 0,
  oldestOpenTask: null,
  incidents: 0,
  incidentsInCalledInstances: 0,
  failedJobs: 0,
  latestIncident: null,
  latestIncidentInCalledInstances: null,
  ...counts,
})

const LATEST_FAILURE = { message: "Cannot resolve identifier", at: "2026-10-21T08:00:02.000Z" }
/** ORD-1001's review task, the world's oldest. */
const OLDEST_TASK = "2026-10-21T08:00:01.000Z"

describe("engine_activity_counts on a Camunda 8 cluster", () => {
  it("sums every version of the key per element onto its latest diagram, what it lacks null", async () => {
    const { asked, counts } = server()

    const data = await counts({ processDefinitionKey: "pulse-order" })

    expect(data).toMatchObject({
      engine: "cluster",
      processDefinitionKey: "pulse-order",
      processDefinitionName: "Order fulfillment",
      definitionId: ORDER_2,
      version: 2,
      versionsCounted: 2,
    })
    expect(data).not.toHaveProperty("tenants")
    expect(data.activities).toStrictEqual([
      row("Activity_ReviewOrder", { running: 2, openTasks: 2, oldestOpenTask: OLDEST_TASK }),
      row("Activity_ChargePayment", {
        incidents: 1,
        failedJobs: 1,
        latestIncident: LATEST_FAILURE,
      }),
    ])
    expect(asked.statistics.sort()).toStrictEqual([ORDER_1, ORDER_2].sort())
    const charge = data.decorations.find(({ elementId }) => elementId === "Activity_ChargePayment")
    expect(charge).toMatchObject({ incident: true })
  })

  it("names no called instance's latest incident, the copy a call activity holds counted apart", async () => {
    const { counts } = server()

    const data = await counts({ processDefinitionKey: "pulse-dispatch" })

    const call = data.activities.find(
      ({ activityId }) => activityId === "Activity_PrintShippingLabel",
    )
    expect(call).toMatchObject({
      incidents: 0,
      incidentsInCalledInstances: 1,
      latestIncident: null,
      latestIncidentInCalledInstances: null,
    })
  })

  it("counts one version number on its own diagram, and reads only the versions that run", async () => {
    const idle = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      listVersions: async (process, tenant) =>
        (await engine.listVersions(process, tenant)).map((version) =>
          version.definition.id === ORDER_2 ? { ...version, running: 0, withIncident: 0 } : version,
        ),
    })
    const { asked, counts } = server(idle)

    const all = await counts({ processDefinitionKey: "pulse-order" })
    const first = await counts({ processDefinitionKey: "pulse-order", version: 1 })

    expect(asked.statistics).toStrictEqual([ORDER_1, ORDER_1])
    expect(all).toMatchObject({ versionsCounted: 2, definitionId: ORDER_2 })
    expect(first).toMatchObject({ versionsCounted: 1, definitionId: ORDER_1, version: 1 })
    expect(first.activities).toStrictEqual([
      row("Activity_ReviewOrder", { running: 1, openTasks: 1, oldestOpenTask: OLDEST_TASK }),
      row("Activity_ChargePayment", {
        incidents: 1,
        failedJobs: 1,
        latestIncident: LATEST_FAILURE,
      }),
    ])
  })

  it("folds every tenant the key is deployed in and lists them, or counts the one tenantId names", async () => {
    const { asked, counts } = server()

    const every = await counts({ processDefinitionKey: "pulse-label" })
    const south = await counts({ processDefinitionKey: "pulse-label", tenantId: "pulse-south" })

    expect(every).toMatchObject({
      tenants: [null, "pulse-north", "pulse-south"],
      versionsCounted: 4,
    })
    expect(every).toMatchObject({ version: 2 })
    expect(every.activities).toStrictEqual([
      row("Activity_RenderLabel", { incidents: 1, failedJobs: 1, latestIncident: LATEST_FAILURE }),
    ])
    expect(south).toMatchObject({ tenantId: "pulse-south", versionsCounted: 2, activities: [] })
    expect(south).not.toHaveProperty("tenants")
    expect(asked.versions).toStrictEqual([
      "pulse-label@none",
      "pulse-label@pulse-north",
      "pulse-label@pulse-south",
      "pulse-label@pulse-south",
    ])
  })

  it.each([
    [{ processDefinitionKey: "pulse-unknown" }, 'No process definition with key "pulse-unknown"'],
    [
      { processDefinitionKey: "pulse-order", tenantId: "pulse-east" },
      'No process definition with key "pulse-order" is deployed in tenant "pulse-east"',
    ],
    [{ processDefinitionKey: "pulse-order", version: 3 }, "Version 3 of process definition key"],
  ])("refuses %j, never a view of zeros", async (args, message) => {
    const { asked, call } = server()

    const result = await call(args)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(asked.statistics).toStrictEqual([])
  })

  it("words a failed read by the contract's failure", async () => {
    const { call } = server(() => ({
      listVersions: () => Promise.reject(new RuntimeError("unreachable", "The cluster is down.")),
    }))

    const result = await call({ processDefinitionKey: "pulse-order", tenantId: "pulse-north" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[unreachable\] The cluster is down\./)
  })

  /** The world, ChargePayment of pulse-order left undivided in version 1, `second` in version 2. */
  const undivided =
    (second: Partial<ElementStatistics> = {}) =>
    (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      getElementStatistics: async (id: DefinitionId): Promise<readonly ElementStatistics[]> => {
        const rows = (await engine.getElementStatistics(id)).filter(
          (row) => row.elementId !== "Activity_ChargePayment",
        )
        const charge = ElementId("Activity_ChargePayment")
        return id === ORDER_1
          ? [
              ...rows,
              {
                elementId: charge,
                active: 0,
                incidents: 12,
                incidentsInCalledInstances: 0,
                undivided: true,
              },
            ]
          : [
              ...rows,
              ...(second.elementId === undefined
                ? []
                : [
                    {
                      elementId: charge,
                      active: 0,
                      incidents: 0,
                      incidentsInCalledInstances: 0,
                      ...second,
                    },
                  ]),
            ]
      },
    })

  it("counts an undivided container's incidents together, their split unknown, its running a lower bound", async () => {
    const { counts } = server(undivided())

    const data = await counts({ processDefinitionKey: "pulse-order" })

    const charge = data.activities.find(({ activityId }) => activityId === "Activity_ChargePayment")
    expect(charge).toStrictEqual(
      row("Activity_ChargePayment", {
        incidents: 12,
        incidentsInCalledInstances: null,
        failedJobs: 1,
        latestIncident: LATEST_FAILURE,
        undivided: true,
      }),
    )
    const badge = data.decorations.find(({ elementId }) => elementId === "Activity_ChargePayment")
    expect(badge).toMatchObject({
      incident: false,
      counts: [
        { kind: "incidentsInCalledInstances", count: 12, undivided: true },
        { kind: "running", count: 0, atLeast: true },
      ],
    })
  })

  it("keeps the root incidents a version split as known, the sum of every version together", async () => {
    const split = {
      elementId: ElementId("Activity_ChargePayment"),
      active: 1,
      incidents: 2,
      incidentsInCalledInstances: 1,
    }
    const { counts } = server(undivided(split))

    const data = await counts({ processDefinitionKey: "pulse-order" })

    const charge = data.activities.find(({ activityId }) => activityId === "Activity_ChargePayment")
    expect(charge).toMatchObject({
      running: 1,
      incidents: 15,
      incidentsInCalledInstances: null,
      undivided: true,
      ownIncidentsAtLeast: 2,
    })
    const badge = data.decorations.find(({ elementId }) => elementId === "Activity_ChargePayment")
    expect(badge).toMatchObject({
      incident: true,
      counts: [{ count: 15 }, { count: 1, atLeast: true }],
    })
  })
})
