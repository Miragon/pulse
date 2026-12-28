/**
 * Camunda 7's walk of its newest open root incidents for the cause list (#671, slice S5; the
 * design's 3.2): 2,000 deep in pages of 500 through c8-core's walk, on a floor of its own keyed on
 * the filter it pushes down, 30 s per caller, at most 2 walks per caller and engine and 16 callers
 * per engine, gone for every caller after a write; each incident kept compact, its message cut at
 * 300 with its root cause line kept, unless the cut would move its cause; the walk a caller keeps
 * of a cause's first page, which its later page reads where it holds that page whole; and the
 * list's time, its oldest read's. Over a stand-in engine whose incident search holds as many
 * incidents as a test asks for, the newest first (cluster-incidents.test-support.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ElementId,
  IncidentCauses,
  type Incident,
  type PageRequest,
  type ProcessRuntime,
  RootCauses,
} from "@miragon/pulse-engine-core"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { dropAfterWrite, engineClientKey } from "../../lib/engine/per-engine.js"
import type { ResolvedEngine } from "../../lib/engine/resolve-engine.js"
import type * as EngineRuntime from "../../lib/engine/engine-runtime.js"
import { clusterIncident, searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import { buildCauseListData } from "./cause-list-data.js"
import { keptIncident, keptMessage, keptWalkFor, walkCamunda7 } from "./cause-walks.js"

const runtime = vi.hoisted((): { current?: ProcessRuntime } => ({}))

vi.mock("../../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

const as = <T>(user: string, call: () => Promise<T> | T) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, async () => call())

/** A Camunda 7 engine as a call resolves it, with its client, which its floor keys on. */
function engineOf(): ResolvedEngine {
  return { engineId: "shop", client: {} } as unknown as ResolvedEngine
}

/** The engine's runtime with an incident search that holds `total` incidents, each search counted. */
function walking(total: number) {
  const search = vi.fn((_: unknown, page: PageRequest) => searchOf(total)(page))
  runtime.current = worldRuntime({ searchIncidents: search })
  return { search }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:30Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("walkCamunda7", () => {
  it("walks 2,000 incidents in pages of 500, and names the cut", async () => {
    const { search } = walking(2_600)

    const { scan, asOf } = await walkCamunda7(engineOf(), {})

    expect(search.mock.calls.map(([, page]) => page.limit)).toEqual([500, 500, 500, 500])
    expect(scan.items).toHaveLength(2_000)
    expect(scan.truncated).toBe(true)
    expect(asOf).toEqual(new Date("2026-11-30T12:00:30Z"))
  })

  it("keeps a walk per caller and filter for 30 s, then walks anew", async () => {
    const { search } = walking(3)
    const engine = engineOf()

    const first = await as("ada", () => walkCamunda7(engine, {}))
    const again = await as("ada", () => walkCamunda7(engine, {}))
    await as("bob", () => walkCamunda7(engine, {}))
    expect(search).toHaveBeenCalledTimes(2)
    expect(again).toBe(first)

    vi.setSystemTime(new Date("2026-11-30T12:01:00Z"))
    await as("ada", () => walkCamunda7(engine, {}))
    expect(search).toHaveBeenCalledTimes(3)
  })

  it("shows a list as old as its processes, kept by a list of another filter", async () => {
    walking(3)
    const engine = engineOf()
    const { asOf } = await buildCauseListData(engine, {})

    vi.setSystemTime(new Date("2026-11-30T12:00:50Z"))
    const other = await buildCauseListData(engine, { incidentType: "failedJob" })
    expect(asOf).toBe("2026-11-30T12:00:30.000Z")
    expect(other.asOf).toBe(asOf)
  })

  it("keeps 2 walks per caller and engine, the least recently used one going", async () => {
    const { search } = walking(3)
    const engine = engineOf()
    const walk = (filter: Record<string, string>) => as("ada", () => walkCamunda7(engine, filter))

    await walk({ type: "a" })
    await walk({ type: "b" })
    await walk({ type: "a" })
    await walk({ type: "c" })
    expect(search).toHaveBeenCalledTimes(3)
    await walk({ type: "a" })
    expect(search).toHaveBeenCalledTimes(3)
    await walk({ type: "b" })
    expect(search).toHaveBeenCalledTimes(4)
  })

  it("keeps 16 callers per engine, the least recently active one's walks going", async () => {
    const { search } = walking(3)
    const engine = engineOf()
    const callers = Array.from({ length: 17 }, (_, n) => `caller-${String(n)}`)

    for (const caller of callers) await as(caller, () => walkCamunda7(engine, {}))
    expect(search).toHaveBeenCalledTimes(17)
    await as("caller-16", () => walkCamunda7(engine, {}))
    await as("caller-1", () => walkCamunda7(engine, {}))
    expect(search).toHaveBeenCalledTimes(17)
    await as("caller-0", () => walkCamunda7(engine, {}))
    expect(search).toHaveBeenCalledTimes(18)
  })

  it("walks anew for every caller once a write tool answered on its engine", async () => {
    const { search } = walking(3)
    const engine = engineOf()

    await as("ada", () => walkCamunda7(engine, {}))
    await as("bob", () => walkCamunda7(engine, {}))
    dropAfterWrite(engineClientKey(engine.client))
    await as("ada", () => walkCamunda7(engine, {}))
    await as("bob", () => walkCamunda7(engine, {}))

    expect(search).toHaveBeenCalledTimes(4)
  })
})

describe("what a walk keeps of an incident", () => {
  const LONG = `Unknown property used in expression: ${"x".repeat(400)}`

  it("cuts a message at 300 characters where its signature holds", () => {
    expect(keptMessage(LONG)).toBe(LONG.slice(0, 300))
    expect(keptMessage("short")).toBe("short")
  })

  it("keeps the root cause line a cut would lose, after the cut", () => {
    const caused = `Job failed: ${"x".repeat(320)}\nCaused by: java.net.ConnectException: refused`
    const kept = keptMessage(caused)

    expect(kept).toBe(`${caused.slice(0, 300)}\nCaused by: ConnectException: refused`)
    expect(RootCauses.of(kept)).toBe(RootCauses.of(caused))
    expect(IncidentCauses.signature(kept)).toBe(IncidentCauses.signature(caused))
    const near = `Caused by: java.net.ConnectException: refused\n${"x".repeat(320)}`
    expect(keptMessage(near)).toBe(near.slice(0, 300))
  })

  it("keeps a message whole where the cut would move its cause", () => {
    const quoted = `Cannot resolve identifier '${"y".repeat(400)}' in expression`

    expect(IncidentCauses.signature(quoted.slice(0, 300))).not.toBe(
      IncidentCauses.signature(quoted),
    )
    expect(keptMessage(quoted)).toBe(quoted)
  })

  it("keeps its ids, version, element, type, time, retries and job, never its details", () => {
    const kept: Incident = {
      ...clusterIncident(0),
      message: LONG,
      retriesLeft: 0,
      job: { id: "job-1", type: "charge" },
    }
    const details = { kind: "stacktrace", text: "trace", truncated: false } as const

    expect(keptIncident({ ...kept, details })).toStrictEqual({
      ...kept,
      message: LONG.slice(0, 300),
    })
  })
})

describe("keptWalkFor", () => {
  const filter = { elementId: ElementId("chargePayment"), type: "JOB_NO_RETRIES" }

  it("hands a later page the walk this caller keeps of its first page's filter, none of another", async () => {
    walking(2_500)
    const engine = engineOf()

    const walk = await as("ada", () => walkCamunda7(engine, filter))

    expect(await as("ada", () => keptWalkFor(engine, filter))).toBe(walk)
    expect(await as("bob", () => keptWalkFor(engine, filter))).toBeUndefined()
    expect(await as("ada", () => keptWalkFor(engine, { ...filter, type: "other" }))).toBeUndefined()
  })
})
