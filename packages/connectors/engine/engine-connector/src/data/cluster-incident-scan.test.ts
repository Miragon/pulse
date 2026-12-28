/**
 * A Camunda 8 cluster's one incident scan (#767, slice B6), which `engine_status`, the web app's
 * verdict feed and the cockpit share, as the server runs c8-core's walk (`IncidentScans`, whose
 * pages, cut and filter c8-core's test/status/incident-scans.test.ts holds; #841 J1): on ONE
 * runtime per scan, so c8-core's cache of the versions its rows name holds across its pages, by a
 * process's BPMN process id in every tenant, and once per engine and process for every caller
 * within 30 s (owner decision Q9: every caller reads a cluster through the server's one client).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type IncidentFilter,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import {
  scanClusterCause,
  scanClusterFiltered,
  scanClusterIncidents,
} from "./cluster-incident-scan.js"
import {
  clusterIncident,
  clusterOf,
  searchOf,
  worldRuntime,
} from "./cluster-incidents.test-support.js"

/** A cluster whose incident search is `search`, each runtime the server builds counted. */
const clusterSearching = (search: ReturnType<typeof searchOf>) =>
  clusterOf(() => worldRuntime({ searchIncidents: (_, page) => search(page) }))

const as = <T>(user: string, call: () => Promise<T>) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, call)

afterEach(() => {
  vi.useRealTimers()
})

describe("scanClusterIncidents", () => {
  it("walks every page of a scan on one runtime, so the versions its rows name are read once", async () => {
    const search = searchOf(700)
    const { engine, built } = clusterSearching(search)
    const scan = await scanClusterIncidents(engine)
    expect(scan.items.map(({ id }) => id)).toEqual(
      Array.from({ length: 700 }, (_, n) => clusterIncident(n).id),
    )
    expect(search).toHaveBeenCalledTimes(7)
    expect(built).toHaveBeenCalledTimes(1)
  })

  it("reads a process's incidents in every tenant by its BPMN process id", async () => {
    const base = new FakeEngine(FakeWorld.seed().state)
    const search = vi.spyOn(base, "searchIncidents")
    const scan = await scanClusterIncidents(clusterOf(() => base).engine, {
      bpmnProcessId: "pulse-label",
    })
    expect(search).toHaveBeenCalledWith({ bpmnProcessId: "pulse-label" }, { limit: 100 })
    expect(scan.items.map(({ definition }) => definition.bpmnProcessId)).toEqual(["pulse-label"])
  })

  it("scans once per engine and process for every caller within 30 s, then anew", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const search = searchOf(3)
    const { engine } = clusterSearching(search)
    await as("ada", () => scanClusterIncidents(engine))
    await as("bob", () => scanClusterIncidents(engine))
    expect(search).toHaveBeenCalledTimes(1)
    await as("bob", () => scanClusterIncidents(engine, { bpmnProcessId: "pulse-order" }))
    expect(search).toHaveBeenCalledTimes(2)
    vi.setSystemTime(new Date("2026-11-30T12:00:30Z"))
    await as("ada", () => scanClusterIncidents(engine))
    expect(search).toHaveBeenCalledTimes(3)
  })
})

describe("scanClusterFiltered", () => {
  it("is the very scan of the whole cluster, a process and a cause, kept under their keys", async () => {
    const search = searchOf(3)
    const { engine } = clusterSearching(search)

    const whole = await scanClusterIncidents(engine)
    const ofProcess = await scanClusterIncidents(engine, { bpmnProcessId: "pulse-order" })
    const cause = { elementId: "chargePayment", type: "JOB_NO_RETRIES" }
    const { scan: ofCause } = await scanClusterCause(engine, cause)
    expect(search).toHaveBeenCalledTimes(3)

    const process = { bpmnProcessId: BpmnProcessId("pulse-order") }
    const element = { elementId: ElementId(cause.elementId), type: cause.type }
    expect((await scanClusterFiltered(engine, {})).scan).toBe(whole)
    expect((await scanClusterFiltered(engine, process)).scan).toBe(ofProcess)
    expect((await scanClusterFiltered(engine, element)).scan).toBe(ofCause)
    expect(search).toHaveBeenCalledTimes(3)
  })

  it("scans a tenant, a process with a cause and a time raised before under keys of their own", async () => {
    const base = new FakeEngine(FakeWorld.seed().state)
    const search = vi.spyOn(base, "searchIncidents")
    const { engine } = clusterOf(() => base)
    const order = BpmnProcessId("pulse-order")
    const filters = [
      { bpmnProcessId: order, tenantId: TenantId("north") },
      { bpmnProcessId: order, elementId: ElementId("charge"), type: "JOB_NO_RETRIES" },
      { createdBefore: IsoTimestamp("2026-11-30T12:00:00Z") },
    ]

    for (const filter of filters) await scanClusterFiltered(engine, filter)
    for (const filter of filters) await scanClusterFiltered(engine, filter)

    expect(search.mock.calls.map(([filter]) => filter)).toStrictEqual(filters)
  })

  it.each<[string, IncidentFilter, IncidentFilter]>([
    ["tenants", { tenantId: TenantId("north") }, { tenantId: TenantId("south") }],
    ["the tenants together and none", {}, { tenantId: null }],
    ["versions", {}, { definitionId: DefinitionId("pulse-order:1") }],
    ["instances", {}, { instanceId: InstanceId("i1") }],
    [
      "times raised after",
      { createdAfter: IsoTimestamp("2026-11-30T12:00:00Z") },
      { createdAfter: IsoTimestamp("2026-11-30T13:00:00Z") },
    ],
  ])("never answers one filter with another's scan: %s", async (_what, one, other) => {
    const base = new FakeEngine(FakeWorld.seed().state)
    const search = vi.spyOn(base, "searchIncidents")
    const { engine } = clusterOf(() => base)

    await scanClusterFiltered(engine, one)
    await scanClusterFiltered(engine, other)

    expect(search.mock.calls.map(([filter]) => filter)).toStrictEqual([one, other])
  })

  it("names when its scan began, and checks before it walks on a miss alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const { engine } = clusterSearching(searchOf(3))
    const before = vi.fn(() => Promise.resolve())

    const first = await scanClusterFiltered(engine, { type: "JOB_NO_RETRIES" }, { before })
    vi.setSystemTime(new Date("2026-11-30T12:00:20Z"))
    const again = await scanClusterFiltered(engine, { type: "JOB_NO_RETRIES" }, { before })

    expect(before).toHaveBeenCalledTimes(1)
    expect(again).toBe(first)
    expect(first.asOf).toEqual(new Date("2026-11-30T12:00:00Z"))
  })
})
