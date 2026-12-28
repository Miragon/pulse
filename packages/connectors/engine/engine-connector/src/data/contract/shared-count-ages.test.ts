/**
 * The time a floor's answer names where it took a count another part of its call read (#767, the
 * follow-up of #827's open points). A call on a cluster reads each count once, so where two floors
 * miss in one call, the later one takes the counts the earlier part read before it began: the
 * cockpit's process, whose counts per element take the process screen's versions and statistics,
 * and the cockpit's instances of a key, whose list counts take the engine's process statistics.
 * That answer names when the count was read and its floor ages from it (this package's CLAUDE.md:
 * a view names the older of its reads), never from its own later start: 30 s after the shared read,
 * the next call reads anew. An answer that names no time ages from it as well, as the process a
 * status of its key lists does. Where a write drops the floors between the two, the later part's
 * answer holds a count from before the write, so no other call gets it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8Runtime, type CamundaTransport } from "@miragon/pulse-c8-core"
import { currentMcpCall, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { dropAfterWrite } from "../../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { statusProcessesOf } from "../cluster-status-processes.js"
import { buildProcessScreenData } from "../screens/process-screen-data.js"
import { buildContractActivityCounts } from "./activity-counts.js"
import { buildClusterInstancesData } from "./cluster-instances.js"
import { buildClusterProcessData } from "./cluster-process.js"

const T0 = Date.UTC(2026, 11, 3, 12)
const LATER = 10_000
const KEY = "2251799813685249"
const ORDER = {
  processDefinitionKey: KEY,
  processDefinitionId: "pulse-order",
  version: 1,
  tenantId: "<default>",
}
const RUNNING = { activeInstancesWithoutIncidentCount: 3, activeInstancesWithIncidentCount: 0 }
const XML = `<definitions><process id="pulse-order"><serviceTask id="charge" /></process></definitions>`

const rows = (items: readonly object[]) => ({
  items,
  page: { totalItems: items.length, hasMoreTotalItems: false },
})

/** What the cluster answers each read with: one process, its one version, 3 running at charge. */
const ANSWERS: Record<string, unknown> = {
  "GET /topology": { gatewayVersion: "8.10.9", brokers: [] },
  "POST /process-definitions/search": rows([ORDER]),
  "POST /process-definitions/statistics/process-instances": {
    items: [{ processDefinitionId: "pulse-order", tenantId: "<default>", ...RUNNING }],
  },
  "POST /process-definitions/statistics/process-instances-by-version": {
    items: [{ ...ORDER, processDefinitionVersion: 1, ...RUNNING }],
  },
  [`POST /process-definitions/${KEY}/statistics/element-instances`]: {
    items: [{ elementId: "charge", active: 3, incidents: 0 }],
  },
  "POST /process-instances/search": {
    items: [],
    page: { totalItems: 10_000, hasMoreTotalItems: true },
  },
  "POST /incidents/search": rows([]),
}

/** Moves the clock on, so a part that begins after a read begins later than that read was sent. */
const moveOn = () => {
  vi.setSystemTime(Date.now() + LATER)
}

/**
 * A cluster at which `then` happens as the first request of `moving` arrives, the clock moving on
 * `LATER` ms by default; each request it answers in `sent`.
 */
function clusterMovingAt(moving: string, then: (backend: object) => void = moveOn) {
  const sent: string[] = []
  let moved = false
  const answer = (route: string) => {
    sent.push(route)
    if (route === moving && !moved) {
      moved = true
      then(engine.backend)
    }
    if (!(route in ANSWERS)) throw new Error(`no answer to ${route}`)
    return Promise.resolve(structuredClone(ANSWERS[route]))
  }
  const transport: CamundaTransport = {
    get: (path) => answer(`GET ${path}`),
    post: (path) => answer(`POST ${path}`),
    text: (path) => {
      sent.push(`GET ${path}`)
      return Promise.resolve(XML)
    },
    failure: () => undefined,
  }
  const wordsOf = () => ({ message: "failed" })
  const engine = {
    dialect: "c8",
    engineId: "c8",
    provider: { branding: { displayName: "Camunda 8" } },
    backend: { runtime: () => C8Runtime.over(transport, { wordsOf, currentCall: currentMcpCall }) },
  } as unknown as ResolvedContractEngine
  return { engine, sent }
}

/** `build` as one tool call, the scope the server reads a cluster in (`currentMcpCall`). */
const inACall = <T>(build: () => Promise<T>): Promise<T> => runWithMcpRequestInfo({}, build)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("an answer that took a count another part of its call read", () => {
  it("names when that count was read: the cockpit's process and its counts per element", async () => {
    const { engine, sent } = clusterMovingAt(
      "POST /process-definitions/statistics/process-instances-by-version",
    )
    const args = { processDefinitionKey: "pulse-order" }

    const view = await inACall(() => buildClusterProcessData(engine, args))
    expect(Date.now()).toBe(T0 + LATER)
    expect(view.fetchedAt).toBe(new Date(T0).toISOString())
    // The counts' floor answers with the counts the process screen read, and names their time.
    expect((await inACall(() => buildContractActivityCounts(engine, args))).asOf).toBe(
      view.fetchedAt,
    )

    // 30 s after that read, the floor holds it no longer: the next call reads the counts anew.
    vi.setSystemTime(T0 + 30_000)
    const read = sent.length
    expect((await inACall(() => buildContractActivityCounts(engine, args))).asOf).toBe(
      new Date(T0 + 30_000).toISOString(),
    )
    expect(sent.length).toBeGreaterThan(read)
  })

  it("names when that count was read: the cockpit's instances of a key", async () => {
    const { engine, sent } = clusterMovingAt(
      "POST /process-definitions/statistics/process-instances",
    )
    const args = { processDefinitionKey: "pulse-order" }

    const list = await inACall(() => buildClusterInstancesData(engine, args))
    expect(Date.now()).toBe(T0 + LATER)
    expect(list).toMatchObject({ allCount: 3, fetchedAt: new Date(T0).toISOString() })
    const searched = sent.filter((route) => route === "POST /process-instances/search").length

    // 30 s after that read, the list's floor holds it no longer: the next call reads it anew.
    vi.setSystemTime(T0 + 30_000)
    expect((await inACall(() => buildClusterInstancesData(engine, args))).fetchedAt).toBe(
      new Date(T0 + 30_000).toISOString(),
    )
    expect(sent.filter((route) => route === "POST /process-instances/search").length).toBe(
      2 * searched,
    )
  })

  it("goes with that count though it names no time: the process a status of its key lists", async () => {
    const { engine, sent } = clusterMovingAt(
      "POST /process-definitions/statistics/process-instances-by-version",
    )
    const args = { process: "pulse-order" }
    const listed = (runtime = engine.backend.runtime()) =>
      statusProcessesOf(engine, runtime)?.(["pulse-order"])

    await inACall(async () => {
      const runtime = engine.backend.runtime()
      await buildProcessScreenData(engine, args, { runtime })
      await listed(runtime)
    })
    expect(Date.now()).toBe(T0 + LATER)

    vi.setSystemTime(T0 + 29_999)
    const read = sent.length
    await inACall(async () => listed())
    expect(sent.length).toBe(read)
    vi.setSystemTime(T0 + 30_000)
    await inACall(async () => listed())
    expect(sent.length).toBeGreaterThan(read)
  })

  it("stays in its call where a write dropped the floors since that count was read", async () => {
    const { engine, sent } = clusterMovingAt("POST /incidents/search", dropAfterWrite)
    const args = { processDefinitionKey: "pulse-order" }
    const COUNTS = [
      "POST /process-definitions/statistics/process-instances-by-version",
      `POST /process-definitions/${KEY}/statistics/element-instances`,
    ]

    await inACall(() => buildClusterProcessData(engine, args))
    const read = sent.length
    await inACall(() => buildContractActivityCounts(engine, args))
    expect(sent.slice(read)).toEqual(expect.arrayContaining(COUNTS))

    // The later call began after the write: the floor holds its counts for the next one.
    const again = sent.length
    await inACall(() => buildContractActivityCounts(engine, args))
    expect(sent.slice(again)).toEqual([])
  })
})
