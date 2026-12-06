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
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { scanClusterIncidents } from "./cluster-incident-scan.js"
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
