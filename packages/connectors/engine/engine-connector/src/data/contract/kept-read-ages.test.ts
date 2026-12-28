/**
 * How old a Camunda 8 cluster's answer over a kept read is (#767): the overview's health stands on
 * the engine screen's list of processes and the cluster's scan of its newest incidents, as the
 * incidents, a process and the web app's verdict do, a cause on its own scan, each kept 30 s for
 * every caller by a floor of its own, which another view may have filled before. The answer names
 * when the older of its reads began, never its own later start (the verdict names no time), and
 * where it stands on a floor too, that floor ages from there: 30 s after that read the next call
 * reads it anew. A read that only names what is counted (the tenants of a key) makes no answer
 * older.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ElementId, type IncidentFilter, type PageRequest } from "@miragon/pulse-engine-core"
import { searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

/** Within the hour of the scan's oldest incident (11:43:21), which 20 s later it no longer is. */
const T0 = Date.UTC(2026, 10, 30, 12, 43, 10)
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString()
const moveTo = (seconds: number) => vi.setSystemTime(T0 + seconds * 1000)

const CAUSE = { activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }

/** A cluster holding 5,000 open incidents of `CAUSE`, its scans and counts of them recorded. */
function busyCluster() {
  const search = searchOf(5_000)
  const count = vi.fn((filter: IncidentFilter) => {
    void filter
    return Promise.resolve({ count: 3_600 })
  })
  const server = clusterServer(() =>
    worldRuntime({
      searchIncidents: (_: IncidentFilter, page: PageRequest) => search(page),
      countIncidents: count,
    }),
  )
  /** The searches sent since it was asked last. */
  const searched = () => {
    const sent = search.mock.calls.length
    search.mockClear()
    return sent
  }
  return { server, count, searched }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's health over reads another view made", () => {
  it("answers no longer than they do", async () => {
    const { server, searched } = busyCluster()
    const health = () => server.call(ENGINE_HEALTH_DATA)
    await server.call(ENGINE_STATUS)
    searched()

    moveTo(20)
    expect((await health()).fetchedAt).toBe(at(0))
    expect(searched()).toBe(0)

    moveTo(30)
    expect((await health()).fetchedAt).toBe(at(30))
    expect(searched()).toBeGreaterThan(0)
  })

  it("names the scan's time where the scan is the older read, and ages from it", async () => {
    const { server, searched } = busyCluster()
    const health = () => server.call(ENGINE_HEALTH_DATA)
    const processes = () => server.call(ENGINE_SCREEN_PROCESSES_DATA, { engine: "c8" })
    await processes()
    moveTo(20)
    await server.call(ENGINE_STATUS)
    // The list is past its 30 s and read anew, the scan is not.
    moveTo(30)
    await processes()
    searched()

    moveTo(35)
    expect((await health()).fetchedAt).toBe(at(20))
    expect(searched()).toBe(0)

    moveTo(50)
    expect((await health()).fetchedAt).toBe(at(30))
    expect(searched()).toBeGreaterThan(0)
  })

  it("counts the hour before its scan, which holds nothing raised since", async () => {
    const { server } = busyCluster()
    await server.call(ENGINE_STATUS)

    // The scan's oldest lies within the hour before it, so it cannot tell that hour, and what was
    // raised in the 20 s since it does not hold: neither hour is known.
    moveTo(20)
    const { summary } = await server.call(ENGINE_HEALTH_DATA)
    expect(summary).toMatchObject({ lastHourIncidents: null })
  })
})

describe("a cluster's live verdict over reads another view made", () => {
  it("answers no longer than they do", async () => {
    const { server, searched } = busyCluster()
    const verdict = () => server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: "c8" })
    await server.call(ENGINE_STATUS)
    moveTo(20)
    await verdict()
    searched()

    vi.setSystemTime(T0 + 29_999)
    await verdict()
    expect(searched()).toBe(0)
    moveTo(30)
    await verdict()
    expect(searched()).toBeGreaterThan(0)
  })
})

describe("a cluster's view over the scan another view made", () => {
  const KEY = { processDefinitionKey: "pulse-order" }

  it.each([
    ["the incidents", ENGINE_INCIDENTS_DATA, {}, ENGINE_STATUS],
    ["a process", ENGINE_PROCESS_INCIDENTS_DATA, KEY, ENGINE_INCIDENTS_DATA],
  ])("names that scan's time where it is the older read: %s", async (_, view, args, scanning) => {
    const { server } = busyCluster()
    const processes = () => server.call(ENGINE_SCREEN_PROCESSES_DATA, { engine: "c8" })
    await processes()
    moveTo(20)
    await server.call(scanning, args)

    // The list is past its 30 s and read anew, the scan is not.
    moveTo(30)
    await processes()
    expect((await server.call(view, args)).fetchedAt).toBe(at(20))
  })
})

describe("a cluster's counts per element, whose tenants the engine's processes name", () => {
  it("stand 30 s from their own reads: that list is no part of what they count", async () => {
    const { server, searched } = busyCluster()
    const counts = () =>
      server.call(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: "pulse-order" })
    await server.call(ENGINE_SCREEN_PROCESSES_DATA, { engine: "c8" })
    moveTo(20)
    expect((await counts()).asOf).toBe(at(20))
    searched()

    vi.setSystemTime(T0 + 49_999)
    expect((await counts()).asOf).toBe(at(20))
    expect(searched()).toBe(0)

    moveTo(50)
    expect((await counts()).asOf).toBe(at(50))
    expect(searched()).toBeGreaterThan(0)
  })
})

describe("a cluster's cause over the scan another view made", () => {
  it("names that scan's time, counts the hour before it and ages from it", async () => {
    const { server, count, searched } = busyCluster()
    const cause = () => server.call(ENGINE_CLUSTER_DETAIL_DATA, CAUSE)
    await server.call(ENGINE_GET_SCREEN, { screen: "causes", ...CAUSE })
    searched()
    count.mockClear()

    moveTo(20)
    expect(await cause()).toMatchObject({ fetchedAt: at(0), lastHourCount: 3_600 })
    expect(searched()).toBe(0)
    expect(count).toHaveBeenCalledWith({
      elementId: ElementId(CAUSE.activityId),
      type: CAUSE.incidentType,
      createdAfter: at(-3_600),
    })

    moveTo(30)
    expect((await cause()).fetchedAt).toBe(at(30))
    expect(searched()).toBeGreaterThan(0)
  })
})
