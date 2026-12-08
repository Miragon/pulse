/**
 * What the cause list says of the reads behind it (#671, slice S5): a Camunda 7 cause's later page
 * as long from the walk its first page keeps as from the engine, a cluster that lists no process to
 * the server as unknown rather than 0, and a message's root cause line on both dialects alike,
 * though a Camunda 7 walk keeps a message cut at 300 characters. Over the kit's fake engine with
 * its read world handed in as the engine contract's runtime, its incident search patched where a
 * test needs other incidents.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  IncidentCauses,
  type IncidentFilter,
  IsoTimestamp,
  type PageRequest,
  PageCursor,
} from "@miragon/pulse-engine-core"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { clusterIncident } from "../data/cluster-incidents.test-support.js"
import { causeServer } from "./test-support/cause-server.js"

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

/**
 * The incident search of an engine that holds `total` open incidents of one cause, a second apart,
 * the newest first, those raised before the filter's `createdBefore` alone, paged by offset.
 */
function searchBefore(total: number) {
  const all = Array.from({ length: total }, (_, n) => clusterIncident(n))
  return (filter: IncidentFilter, { limit, after }: PageRequest) => {
    const { createdBefore } = filter
    const held = all.filter(
      ({ createdAt }) =>
        createdBefore === undefined || Date.parse(createdAt) < Date.parse(createdBefore),
    )
    const from = after === undefined ? 0 : Number(after)
    const to = Math.min(held.length, from + limit)
    const items = held.slice(from, to)
    return Promise.resolve(to < held.length ? { items, next: PageCursor(String(to)) } : { items })
  }
}

/** The cursor of a later page after the incident `n`. */
const after = (n: number) => `${clusterIncident(n).createdAt}|${clusterIncident(n).id}`

const CAUSE = {
  activityId: "chargePayment",
  incidentType: "JOB_NO_RETRIES",
  messageSignature: IncidentCauses.signature(clusterIncident(0).message),
}

describe("a Camunda 7 cause's later page", () => {
  it("reads the walk its first page keeps where that walk holds the whole page", async () => {
    const { asked, causes } = causeServer(runtime, "c7", { searchIncidents: searchBefore(2_500) })

    await causes(CAUSE)
    const later = await causes({ ...CAUSE, after: after(1_940) })

    expect(asked.searches).toHaveLength(4)
    expect(later.cause?.rows.map(({ id }) => id)).toEqual(
      Array.from({ length: 50 }, (_, n) => clusterIncident(1_941 + n).id),
    )
  })

  it("walks anew, raised before its cursor, where that walk holds less than a page", async () => {
    const { asked, causes } = causeServer(runtime, "c7", { searchIncidents: searchBefore(2_500) })

    await causes(CAUSE)
    const later = await causes({ ...CAUSE, after: after(1_990) })

    const before = IsoTimestamp(
      new Date(Date.parse(clusterIncident(1_990).createdAt) + 1).toISOString(),
    )
    expect(asked.searches.slice(4).map(([filter]) => filter.createdBefore)).toEqual([
      before,
      before,
    ])
    expect(later.cause?.rows.map(({ id }) => id)).toEqual(
      Array.from({ length: 50 }, (_, n) => clusterIncident(1_991 + n).id),
    )
  })
})

describe("a cluster that lists no process to the server", () => {
  const empty = {
    listDefinitions: () => Promise.resolve([]),
    searchIncidents: () => Promise.resolve({ items: [] }),
  }

  it("says its incidents are unknown, never 0, and counts no cause", async () => {
    const { asked, causes } = causeServer(runtime, "cluster", empty)

    const whole = await causes()
    const cause = await causes(CAUSE)

    expect(whole).toMatchObject({
      read: { incidents: 0, complete: true },
      totals: null,
      processes: null,
      groups: null,
      types: null,
      unread: ["noProcessListed"],
    })
    expect(cause.unread).toStrictEqual(["noProcessListed"])
    expect(cause.cause).toBeUndefined()
    expect(asked.counts).toStrictEqual([])
  })

  it("heads what its walk holds, at least, where the walk holds incidents", async () => {
    const { causes } = causeServer(runtime, "cluster", {
      listDefinitions: () => Promise.resolve([]),
      searchIncidents: searchBefore(3),
    })

    const data = await causes()

    expect(data.unread).toBeUndefined()
    expect(data.processes).toMatchObject([
      { bpmnProcessId: "pulse-order", incidents: 3, incidentsAtLeast: true, unlisted: true },
    ])
  })

  it("is a Camunda 7 engine's empty list, exact, as its verdict judges it", async () => {
    const { causes } = causeServer(runtime, "c7", empty)

    const data = await causes()

    expect(data.totals).toMatchObject({ processes: 0, incidents: 0 })
    expect(data.unread).toStrictEqual(["outsideAnyProcess"])
  })
})

describe("a message whose root cause line lies past 300 characters", () => {
  const message = `Job failed: ${"x".repeat(320)}\nCaused by: java.net.ConnectException: Connection refused`
  const search = () => Promise.resolve({ items: [{ ...clusterIncident(0), message }] })

  it("names the same root cause on a Camunda 7 engine as on a cluster", async () => {
    const c7 = await causeServer(runtime, "c7", { searchIncidents: search }).causes()
    const cluster = await causeServer(runtime, "cluster", { searchIncidents: search }).causes()

    expect(cluster.groups?.[0]?.rootCause).toBe("ConnectException: Connection refused")
    expect(c7.groups?.[0]?.rootCause).toBe(cluster.groups?.[0]?.rootCause)
    expect(c7.groups?.[0]?.message).toBe(cluster.groups?.[0]?.message)
  })
})
