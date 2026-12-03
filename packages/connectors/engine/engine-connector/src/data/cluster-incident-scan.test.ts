/**
 * A Camunda 8 cluster's one incident scan (#767, slice B6), which `engine_status` and the web app's
 * verdict feed share: newest first through the contract's incident search, 100 a page (the page
 * c8-core's skip cap is sized to, so versions the cluster no longer answers never fail it), on ONE
 * runtime per scan (so c8-core's cache of the versions its rows name holds across its pages), at
 * most 1,000 incidents with the cut named, and one scan per engine and process for every caller
 * within 30 s (owner decision Q9: every caller reads a cluster through the server's one client).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { createC8Connection } from "../lib/engine/c8-connection.js"
import { c8RuntimeOf } from "../lib/engine/engine-runtime.js"
import { c8Platform, CLUSTER as CLUSTER_URL, json } from "../lib/engine/test-support/c8-platform.js"
import { CLUSTER_SCAN_LIMIT, scanClusterIncidents } from "./cluster-incident-scan.js"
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

/** The version every row the cluster still answers names; every third row's it answers 404. */
const KEPT_VERSION = "2251799813685249"

/** An open incident as a cluster's search lists it: the `n`th newest, every third of a gone version. */
const incidentRow = (n: number) => ({
  incidentKey: String(9_000_000 + n),
  processInstanceKey: String(8_000_000 + n),
  processDefinitionKey: n % 3 === 2 ? String(3_000_000 + n) : KEPT_VERSION,
  processDefinitionId: "pulse-order",
  elementId: "chargePayment",
  errorType: "JOB_NO_RETRIES",
  errorMessage: `Card declined for order ${n}`,
  creationTime: new Date(Date.UTC(2026, 10, 30, 12) - n * 1000).toISOString(),
  state: "ACTIVE",
})

/** The version the cluster still answers, by its key and among the versions of its process. */
const KEPT_DEFINITION = {
  processDefinitionKey: KEPT_VERSION,
  processDefinitionId: "pulse-order",
  version: 1,
  tenantId: "<default>",
}

/** The versions of the processes a search names: the kept one where it names pulse-order. */
function versionSearch({ body }: { readonly body: string }) {
  const { filter } = JSON.parse(body) as { filter: { processDefinitionId: { $in: string[] } } }
  const items = filter.processDefinitionId.$in.includes("pulse-order") ? [KEPT_DEFINITION] : []
  return json({ items, page: { totalItems: items.length, hasMoreTotalItems: false } })
}

/**
 * A cluster of `total` open incidents behind c8-core's runtime, paged by its cursor, a third of them
 * of versions it no longer answers (deleted while their instances run), and the pages the scan asked.
 */
function clusterWithGoneVersions(total: number) {
  const asked: number[] = []
  const platform = c8Platform({
    "GET /v2/topology": () => json({ gatewayVersion: "8.10.9", brokers: [] }),
    [`GET /v2/process-definitions/${KEPT_VERSION}`]: () => json(KEPT_DEFINITION),
    "POST /v2/process-definitions/search": versionSearch,
    "POST /v2/incidents/search": ({ body }) => {
      const { limit, after } = (JSON.parse(body) as { page: { limit: number; after?: string } })
        .page
      asked.push(limit)
      const from = after === undefined ? 0 : Number(after)
      const items = Array.from({ length: Math.min(limit, total - from) }, (_, n) =>
        incidentRow(from + n),
      )
      const endCursor = String(from + items.length)
      return json({ items, page: { totalItems: total, hasMoreTotalItems: false, endCursor } })
    },
  })
  const runtime = c8RuntimeOf(
    createC8Connection({ id: "c8", baseUrl: CLUSTER_URL }, { type: "none" }, {}, platform),
  )
  return { ...clusterOf(() => runtime()), asked }
}

describe("scanClusterIncidents", () => {
  it("reads a cluster's every open incident, newest first, where they fit the scan", async () => {
    const search = searchOf(700)
    const { engine, built } = clusterSearching(search)
    const scan = await scanClusterIncidents(engine)
    expect(scan.truncated).toBe(false)
    expect(scan.items.map(({ id }) => id)).toEqual(
      Array.from({ length: 700 }, (_, n) => clusterIncident(n).id),
    )
    expect(search.mock.calls.map(([page]) => page)).toEqual([
      { limit: 100 },
      ...[100, 200, 300, 400, 500, 600].map((after) => ({ limit: 100, after: String(after) })),
    ])
    // Every page on one runtime, so the versions its rows name are read once for the scan.
    expect(built).toHaveBeenCalledTimes(1)
  })

  it("stops at 1,000 incidents and says it stopped, so what it counts is a lower bound", async () => {
    const search = searchOf(2500)
    const scan = await scanClusterIncidents(clusterSearching(search).engine)
    expect(scan.items).toHaveLength(CLUSTER_SCAN_LIMIT)
    expect(scan.truncated).toBe(true)
    expect(search).toHaveBeenCalledTimes(10)
  })

  it("says nothing was cut where the cluster's last incident ends the scan", async () => {
    const scan = await scanClusterIncidents(clusterSearching(searchOf(1000)).engine)
    expect(scan.items).toHaveLength(1000)
    expect(scan.truncated).toBe(false)
  })

  it("reads past the versions a cluster no longer answers, a page no larger than c8-core skips for", async () => {
    // A third of the cluster's 1,800 incidents name a version it answers 404 for: c8-core fills a
    // page past at most 100 such rows, so a page of 500 would fail the scan (PastTheCapError)
    // where the incident screen reads the same rows.
    const { engine, asked } = clusterWithGoneVersions(1800)
    const scan = await scanClusterIncidents(engine)
    expect(scan.items).toHaveLength(CLUSTER_SCAN_LIMIT)
    expect(scan.truncated).toBe(true)
    expect(scan.items.every(({ definition }) => definition.id === KEPT_VERSION)).toBe(true)
    expect(Math.max(...asked)).toBe(100)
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
